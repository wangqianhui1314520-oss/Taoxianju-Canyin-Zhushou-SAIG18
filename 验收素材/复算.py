"""仅读取同目录里的虚构 CSV。复算期望值，不调用应用、模型或发送服务。"""
import csv
import re
import sys
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TODAY = date(2026, 12, 18)
START = TODAY - timedelta(days=29)
MENU = {"鱼籽炸酱面": 1800, "芝麻热干面": 1200, "五香卤蛋": 200}


def check(actual, expected, label):
    if actual != expected:
        raise ValueError(f"{label}：复算 {actual!r}，期望 {expected!r}")


def read(name, width):
    with (ROOT / f"{name}.csv").open(encoding="utf-8-sig", newline="") as f:
        header, *rows = csv.reader(f)
    check(len(header), width, name)
    for i, row in enumerate(rows, 2):
        check(len(row), width, f"{name} 第{i}行列数")
    return rows


def fen(value):
    if not re.fullmatch(r"[0-9]+\.[0-9]{2}", value):
        raise ValueError(f"金额须为非负数，保留两位小数：{value!r}")
    return int(value.replace(".", ""))


def yuan(value):
    return f"{value // 100}.{value % 100:02d}"


def ledger():
    days = {}
    for day, fish, sesame, egg, cost, weather in read("30天账本", 6):
        d = date.fromisoformat(day)
        check(d, START + timedelta(days=len(days)), "连续营业日")
        qty = tuple(map(int, (fish, sesame, egg)))
        check(min(qty) >= 0, True, day)
        revenue = sum(q * p for q, p in zip(qty, MENU.values()))
        days[d] = (*qty, revenue, fen(cost))
    check(len(days), 30, "账本天数")
    print("#18 录音前账本 | 鱼籽炸酱面 / 芝麻热干面 / 五香卤蛋 | 营业额 / 采购（元）")
    monday = TODAY - timedelta(days=TODAY.weekday())
    for label, first, last, expected in [
        ("当日", TODAY, TODAY, (76, 21, 29, 167800, 21860)),
        ("上周", monday - timedelta(days=7), monday - timedelta(days=1), (427, 180, 202, 1025000, 221360)),
        ("本周", monday, TODAY, (308, 122, 128, 726400, 140230)),
        ("近7日", TODAY - timedelta(days=6), TODAY, (447, 179, 193, 1058000, 209440)),
        ("近30日", START, TODAY, (1831, 791, 846, 4414200, 928220)),
    ]:
        rows = [v for d, v in days.items() if first <= d <= last]
        totals = tuple(map(sum, zip(*rows)))
        check(totals, expected, label)
        a, b, c, revenue, cost = totals
        print(f"{label} {first}~{last} | {a} / {b} / {c} | {yuan(revenue)} / {yuan(cost)}")
    target = TODAY + timedelta(days=1)
    bowls = [v[0] + v[1] for d, v in days.items() if d.weekday() == target.weekday()][-4:]
    check(bowls, [96, 105, 98, 101], "前四个周六")
    print(f"{target} 备料依据：{bowls}，均值 {sum(bowls) / 4:g} 碗")
    for weather, stock, expected in [
        ("小雨", 3500, (90, 10000)), ("晴", 3500, (100, 11500)),
        ("缺报", 3500, (100, 11500)), ("小雨", 15000, (90, 0)),
    ]:
        factor = 90 if weather == "小雨" else 100
        n = (sum(bowls) * factor + 399) // 400  # 4 日均值乘以百分数，整碗向上取整
        buy = max(0, 150 * n - stock)
        check((n, buy), expected, weather)
        print(f"{weather}：库存 {stock/1000:g} kg，备 {n} 碗，采购 {buy/1000:g} kg")
    return days


def speech(days):
    ids = [row[0] for row in read("语音题", 7)]
    check(ids, [f"V{i:02d}" for i in range(1, 11)], "题号")
    answers = read("语音答案", 12)
    check([r[0] for r in answers], sorted(ids + ["V01", "V05", "V10"]), "答案行")
    changes = Counter()
    for key, day, kind, item, mode, q, unit, price, base, add, value, action in answers:
        d = date.fromisoformat(day)
        offset = {"V05": 1, "V07": 2}.get(key, 0)
        check(d, TODAY - timedelta(days=offset), key)
        if kind == "采购":
            check(action, "待确认", key)
            if mode == "按单价":
                check(fen(value), int(q) * fen(price), key)
            else:
                check((mode, fen(value)), ("总价", {"V01": 4600, "V06": 4650, "V10": 880}[key]), key)
        elif key == "V09":
            check((kind, item, q, unit, price, base, add, value, action),
                  ("销售", "", "3", "碗", "", "", "", "", "追问面种"), key)
        else:
            i = list(MENU).index(item)
            check((kind, unit, fen(price), int(base)), ("销售", ("碗", "碗", "个")[i], MENU[item], days[d][i]), key)
            qty = {"全天总数": int(q) - int(base), "增量": int(q)}[mode]
            if qty < 0:
                check((add, value, action), ("", "", "核查差异"), key)
            else:
                check((int(add), fen(value), action), (qty, qty * MENU[item], "待确认" if qty else "无需补记"), key)
        if key == "V01":
            changes[kind] += fen(value)
    result = (days[TODAY][3] + changes["销售"], days[TODAY][4] + changes["采购"])
    check(result, (175000, 26460), "V01 确认后")
    print(f"语音题 {len(ids)} 句，参考答案 {len(answers)} 行；仅确认 V01 后：营业额 {yuan(result[0])}，采购 {yuan(result[1])} 元")


def ratio(counts):
    active = [n for n in counts.values() if n > 0]
    return f"{sum(n >= 2 for n in active)}÷{len(active)}" if active else "暂无消费会员"


def history():
    counts = Counter()
    seen = set()
    net = points = 0
    for day, member, order, status, paid, refunded in read("会员订单", 6):
        check(order in seen, False, f"重复订单 {order}")
        seen.add(order)
        if not START <= date.fromisoformat(day) <= TODAY:
            continue
        paid, refunded = fen(paid), fen(refunded)
        check(0 <= refunded <= paid, True, order)
        expected = "取消" if not paid else "全退" if refunded == paid else "部分退" if refunded else "已付"
        check(status, expected, order)
        if status not in ("取消", "全退"):
            counts[member] += 1
            net += paid - refunded
            points += (paid - refunded) // 100
    check(counts, Counter({f"M{i:03d}": 2 if i <= 7 else 1 for i in range(1, 21)}), "按会员去重")
    check((net, points, ratio(counts)), (44250, 442, "7÷20"), "净额、积分、复购")
    check(ratio({}), "暂无消费会员", "空窗口")
    print(f"#21 历史：{sum(counts.values())} 单，净实付 {yuan(net)} 元，{points} 分，复购 {ratio(counts)} = 35%")
    return counts


def replay(counts):
    subscribed, coupon = False, "未发"
    orders, refunds = {}, set()
    rows = read("会员边界", 11)
    check([r[0] for r in rows], [f"B{i:02d}" for i in range(1, 22)], "边界步骤")
    for step, act, oid, rid, raw, *expected in rows:
        amount = fen(raw) if raw else 0
        if act == "入会":
            result = "加入成功"
        elif act in ("订阅站内", "退订站内"):
            subscribed = act == "订阅站内"
            result = "已订阅" if subscribed else "已退订"
        elif act in ("检查站内提醒", "检查短信提醒"):
            result = "有资格" if subscribed and act == "检查站内提醒" else "跳过"
        elif act == "领生日券":
            if coupon == "未发":
                result, coupon = "已发券", "可用"
            else:
                result = "本年已领"
        elif act == "退款":
            if rid in refunds:
                result = "原退款重放"
            elif amount > orders[oid]:
                result = "超过可退额"
            else:
                refunds.add(rid)
                orders[oid] -= amount
                result = "部分退" if orders[oid] else "全退"
        elif act in ("试算用券", "用券结算", "无券结算"):
            use = act != "无券结算"
            if oid in orders:
                result = "原单重放"
            elif use and coupon != "可用":
                result = "券已用"
            elif use and amount < 1500:
                result = "未达门槛"
            elif act == "试算用券":
                result = "应付" + yuan(amount - 300)
            else:
                orders[oid] = amount - (300 if use else 0)
                result = "实付" + yuan(orders[oid])
                if use:
                    coupon = "已用"
        else:
            raise ValueError(f"{step}：未知动作 {act}")
        counts["M021"] = sum(v > 0 for v in orders.values())
        points = sum(v // 100 for v in orders.values())
        actual = [result, "是" if subscribed else "否", coupon, str(points), str(counts["M021"]), ratio(counts)]
        check(actual, expected, step)
    print(f"M021 顺序复算 {len(rows)} 步：最终 {points} 分，券{coupon}，复购 {ratio(counts)}；空窗口：{ratio({})}")


if __name__ == "__main__":
    if not sys.stdout.isatty():
        sys.stdout.reconfigure(encoding="utf-8")
    speech(ledger())
    replay(history())
    print("仅核对虚构样本与参考值；未测语音、真机、应用或消息投递。")
