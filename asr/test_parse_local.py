"""#18 本地解析器回归：十句题卡逐字段对照标准答案。零依赖，node 版等价。"""
import csv
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from parse_local import parse

ROOT = Path(__file__).resolve().parent.parent
DISH_UNIT = {"鱼籽炸酱面": "碗", "芝麻热干面": "碗", "五香卤蛋": "个"}
MODE = {"全天总数": "total", "增量": "add", "总价": "sum", "按单价": "each"}


def fen(v):
    return int(round(float(v) * 100)) if v else None


def expected_rows():
    ans = list(csv.reader(open(ROOT / "验收素材/语音答案.csv", encoding="utf-8-sig")))[1:]
    out = {}
    for key, day, kind, name, mode, q, unit, price, base, add, value, action in ans:
        cents = fen(value) if kind == "采购" and value else None
        # 答案按'总价'记(cents=总额)；解析器按单价口径 each 时存单价
        mode_en = MODE.get(mode, mode)
        if mode == "按单价" and q and cents:
            cents = round(cents / int(q))
        out.setdefault(key, []).append(dict(
            day={"2026-12-18": 0, "2026-12-17": -1, "2026-12-16": -2}[day],
            kind="sale" if kind == "销售" else "buy",
            name=name or None,
            mode=mode_en,
            qty=int(q) if q else None,
            unit=unit or None,
            cents=cents,
        ))
    return out


def norm(rows):
    out = []
    for r in rows:
        out.append(dict(day=r["day"], kind=r["kind"], name=r["name"], mode=r["mode"],
                        qty=r["qty"], unit=r["unit"], cents=r["cents"]))
    return out


def main():
    qs = list(csv.reader(open(ROOT / "验收素材/语音题.csv", encoding="utf-8-sig")))[1:]
    exp = expected_rows()
    passed = 0
    for row in qs:
        key, text = row[0], row[1]
        got = norm(parse(text))
        want = exp[key]
        ok = got == want
        passed += ok
        print(f"{key} {'PASS' if ok else 'FAIL'}  {text}")
        if not ok:
            print("   got :", got)
            print("   want:", want)
    print(f"\n解析准确率 {passed}/{len(qs)}")
    return 0 if passed == len(qs) else 1


if __name__ == "__main__":
    sys.exit(main())
