"""#18 本地口语解析器：转写文本 -> 结构化草稿行。零网络、零模型、零付费。
输入是本地 ASR 的转写；输出与 backend/biz.mjs parseTranscript 同构的 rows。
只识别陶仙居三品与白名单原料；金额按分、数量按整数，不猜测、不落账。"""
import re
import sys
import json

CN_DIGIT = {"零": 0, "〇": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4, "五": 5,
            "六": 6, "七": 7, "八": 8, "九": 9}
NUM = r"[零〇一二两三四五六七八九十百\d]+"
# 金额头部：ASR 常把「四十六块五」写成「46.5块」，两种写法都要认
MONEY_HEAD = rf"(?:\d+(?:\.\d+)?|{NUM})"
QTY_UNIT = r"(?:碗|个|斤|公斤|千克|袋|把|包|瓶|桶|件|克)"
DISH_PATTERNS = [
    ("鱼籽炸酱面", ["鱼籽炸酱面", "鱼籽面", "炸酱面"]),
    ("芝麻热干面", ["芝麻热干面", "热干面"]),
    ("五香卤蛋", ["五香卤蛋", "卤蛋"]),
]
PURCHASE = ["鸡蛋", "芝麻酱", "葱花", "香葱", "面条", "鲜面", "醋", "食用油", "鱼籽"]
FULL_NAME = {"鸡蛋": "鸡蛋", "芝麻酱": "芝麻酱", "葱花": "葱花", "香葱": "葱花",
             "面条": "面条", "鲜面": "鲜面", "醋": "醋", "食用油": "食用油", "鱼籽": "鱼籽"}


def cn_number(s):
    s = s.strip()
    if not s:
        return None
    if re.fullmatch(r"\d+(?:\.\d+)?", s):
        return float(s) if "." in s else int(s)
    total, section, number = 0, 0, None
    for ch in s:
        if ch in CN_DIGIT:
            number = CN_DIGIT[ch]
        elif ch == "十":
            section += (number if number is not None else 1) * 10
            number = None
        elif ch == "百":
            section += (number if number is not None else 1) * 100
            number = None
        else:
            return None
    return section + (number if number is not None else 0)


def money_from(token):
    """'四十六块五'->4650分 '八块八'->880 '四十六元'->4600 '46.5块'->4650 '32.5块'->3250"""
    m = re.fullmatch(rf"({MONEY_HEAD})(?:块|元)({NUM})?", token)
    if m:
        head, tail = m.group(1), m.group(2)
        if "." in head:                      # ASR 直接给小数：46.5块 / 8.8块
            whole = float(head)
            if tail:                         # 极少见：46.5块5 → 46.55
                digits = "".join(str(CN_DIGIT.get(c, c)) for c in tail)
                if digits.isdigit():
                    whole += int(digits) / 10 ** len(digits)
            return int(round(whole * 100))
        whole = cn_number(head)
        if whole is None:
            return None
        if tail:
            digits = "".join(str(CN_DIGIT.get(c, c)) for c in tail)
            if not digits.isdigit():
                return None
            return int(round((whole + int(digits) / 10 ** len(digits)) * 100))
        return int(round(whole * 100))
    v = cn_number(token)
    return int(round(v * 100)) if v is not None else None


def find_money(text):
    # 排除'一共/一起'的'一'：金额须是'数字+块/元'（支持 46.5块 这类小数写法）
    for m in re.finditer(rf"({MONEY_HEAD})(?:块|元)({NUM})?", text):
        val = money_from(m.group(0))
        if val is not None:
            return val
    return None


def day_offset(text):
    if "前天" in text:
        return -2
    if "昨天" in text or "昨日" in text:
        return -1
    return 0


def split_clauses(text):
    return [c for c in re.split(r"[，,。；;！!]", text) if c.strip()]


def dish_hits(clause):
    hits = []
    for name, aliases in DISH_PATTERNS:
        for alias in aliases:
            for m in re.finditer(re.escape(alias), clause):
                hits.append((m.start(), len(alias), name))
    # 去重叠：同位置保留最长别名
    hits.sort(key=lambda h: (h[0], -h[1]))
    kept = []
    for h in hits:
        if not any(h[0] < k[0] + k[1] and k[0] < h[0] + h[1] for k in kept):
            kept.append(h)
    return sorted([(p, name) for p, _, name in kept])


def number_hits(clause, excluded=()):
    out = []
    for m in re.finditer(NUM, clause):
        # 排除'一共/一起/一直'里被当数字的'一'
        if m.group(0) in ("一",) and clause[m.end():m.end() + 1] in ("共", "起", "直", "样", "会"):
            continue
        # 排除菜品名内部数字（如'五香卤蛋'的'五'）
        if any(a <= m.start() < b for a, b in excluded):
            continue
        v = cn_number(m.group(0))
        if v is not None:
            out.append((m.start(), m.end(), v))
    return out


def nearest_num(pos, hits, used):
    """取距离菜品最近的数字：优先左侧紧邻(十碗热干面)，否则右侧(卖了八十碗)。"""
    avail = [(i, h) for i, h in enumerate(hits) if i not in used]
    if not avail:
        return None, None
    # 左侧：数字后紧跟量词再紧跟菜品 = '十碗热干面'
    left = [(i, h) for i, h in avail if h[1] <= pos]
    right = [(i, h) for i, h in avail if h[0] >= pos]
    # 若有量词紧贴菜品左侧(like 碗热干面)，选最近的左侧数字
    seg = max((h for _, h in left), key=lambda x: x[1]) if left else None
    seg_right = min((h for _, h in right), key=lambda x: x[0] - pos) if right else None
    if seg and seg_right:
        between = seg_right[0] - pos
        # 左侧数字到菜品间隔小(<=3字，量词紧邻)优先
        choose = seg if (pos - seg[1]) <= 3 and (pos - seg[1]) <= between else seg_right
    else:
        choose = seg or seg_right
    if choose is None:
        return None, None
    idx = next(i for i, h in avail if h == choose)
    used.add(idx)
    return choose[2], choose


# ASR 同音/错字归一化：整词替换避免单字误伤（"鱼子面"→"鱼籽面"、"五箱卤蛋"→"五香卤蛋"）
ASR_WORD_FIX = {
    "鱼子": "鱼籽", "鱼仔": "鱼籽", "鱼紫": "鱼籽", "余子": "鱼籽",
    "五箱": "五香", "五乡": "五香", "五湘": "五香",
    "鲁蛋": "卤蛋", "卤旦": "卤蛋",
    "热杆": "热干", "热乾": "热干", "热甘": "热干",
    "芝麻浆": "芝麻酱", "脂麻酱": "芝麻酱",
    "冲花": "葱花", "鸡旦": "鸡蛋",
    "炸将面": "炸酱面",
}
ASR_CHAR_FIX = str.maketrans({"代": "袋"})


def normalize_text(t):
    for a, b in ASR_WORD_FIX.items():
        t = t.replace(a, b)
    return t.translate(ASR_CHAR_FIX)


def _expand_clause(c):
    """ASR 输出常无标点：在纠正词前、买卖混合意图转折处拆成单一意图子句。"""
    for kw in ("不对", "错了", "改成", "改为"):
        i = c.find(kw)
        if i > 0:
            return _expand_clause(c[:i]) + _expand_clause(c[i:])
    has_sale = "卖" in c
    buy_pos = [c.find(k) for k in ("买", "进", "购") if c.find(k) >= 0]
    if has_sale and buy_pos:
        s, b = c.find("卖"), min(buy_pos)
        if s < b:
            return _expand_clause(c[:b]) + _expand_clause(c[b:])
        if b < s:
            return _expand_clause(c[:s]) + _expand_clause(c[s:])
    return [c]


def expand_clauses(clauses):
    out = []
    for c in clauses:
        out.extend(_expand_clause(c))
    return [c for c in out if c.strip()]


def parse(text):
    text = normalize_text(text.strip())
    offset = day_offset(text)
    clauses = expand_clauses(split_clauses(text))
    rows = []

    # 纠正分句索引：'不对，是九碗' -> 其后紧跟的数字覆盖上一笔销售
    # 可能跨分句：['...热干面', '不对', '是九碗']
    correction = {}
    for i, c in enumerate(clauses):
        if any(k in c for k in ("不对", "改", "错了")):
            merged = c + ("，" + clauses[i + 1] if i + 1 < len(clauses) and not any(x in clauses[i + 1] for x in ("卖", "买")) else "")
            m = re.search(rf"(?:是|改成|改为)?\s*({NUM})\s*{QTY_UNIT}", merged)
            if m:
                correction[i] = cn_number(m.group(1))

    # 全局金额/单价（金额可能在独立分句，如'一共四十六块五'）
    global_money = find_money(text)
    me_global = re.search(rf"每{QTY_UNIT}?\s*({MONEY_HEAD}(?:块|元)(?:{NUM})?)", text)
    global_each = money_from(me_global.group(1)) if me_global else None

    for ci, c in enumerate(clauses):
        if "不对" in c or "错了" in c or not c.strip():
            continue

        is_purchase = ("买" in c or "进" in c or "购" in c) and "卖" not in c

        if is_purchase:
            for ing in PURCHASE:
                idx = c.find(ing)
                if idx < 0:
                    continue
                qty, unit = None, None
                mq = re.search(rf"({NUM})\s*({QTY_UNIT})", c[:idx + len(ing) + 6])
                if mq:
                    qty, unit = cn_number(mq.group(1)), mq.group(2)
                local_money = find_money(c)
                if global_each is not None:
                    cents, mode = global_each, "each"
                elif local_money is not None:
                    cents, mode = local_money, "sum"
                else:
                    cents, mode = global_money, "sum"
                rows.append(dict(day=offset, kind="buy", name=FULL_NAME[ing], mode=mode,
                                 qty=qty, unit=unit, cents=cents))
                break
            continue

        if "卖" in c:
            dh = dish_hits(c)
            # 计算菜品名覆盖区间，排除其内部数字
            excluded = []
            for name, aliases in DISH_PATTERNS:
                for alias in aliases:
                    start = 0
                    while True:
                        k = c.find(alias, start)
                        if k < 0:
                            break
                        excluded.append((k, k + len(alias)))
                        start = k + 1
            hits = number_hits(c, excluded)
            used = set()
            if dh:
                for pos, name in dh:
                    qty, _ = nearest_num(pos, hits, used)
                    # 纠正：若下一分句是'不对，是九碗'，以其数字覆盖本笔
                    if (ci + 1) in correction:
                        qty = correction[ci + 1]
                    # 口径判定：有"一共/总共"=全天总数；有"又/另外/再/还/补/刚"=增量；都没有=口径待问（不臆测）
                    has_total = any(k in c for k in ("一共", "总共", "共计"))
                    has_add = any(k in c for k in ("又", "另", "再", "还", "补", "刚"))
                    mode = "total" if has_total else ("add" if has_add else "unknown")
                    unit = "个" if name == "五香卤蛋" else "碗"
                    rows.append(dict(day=offset, kind="sale", name=name, mode=mode,
                                     qty=qty, unit=unit, cents=None))
            elif "面" in c:  # 只说'面'，不猜品种
                qty, _ = nearest_num(c.find("面"), hits, used)
                rows.append(dict(day=offset, kind="sale", name=None, mode="add",
                                 qty=qty, unit="碗", cents=None))
    return rows


if __name__ == "__main__":
    raw = sys.argv[1] if len(sys.argv) > 1 else sys.stdin.read()
    print(json.dumps(parse(raw), ensure_ascii=False))
