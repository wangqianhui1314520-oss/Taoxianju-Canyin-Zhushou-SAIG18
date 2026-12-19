"""#18 纠错层自测：规则生效、长词优先、不误改数量。运行：python asr/test_normalize.py"""
from normalize_text import load_rules, normalize

CASES = [
    ("今天鱼子面一共卖了八十碗", "今天鱼籽面一共卖了八十碗", [("鱼子面", "鱼籽面")]),
    ("今天五箱卤蛋总共卖了三十一个", "今天五香卤蛋总共卖了三十一个", [("五箱卤蛋", "五香卤蛋")]),
    ("又买了八块八的葱华", "又买了八块八的葱花", [("葱华", "葱花")]),
    ("今天买了五箱鸡蛋", "今天买了五箱鸡蛋", []),            # 数量不能被误改
    ("今天鱼籽面一共卖了八十碗", "今天鱼籽面一共卖了八十碗", []),  # 已正确则不重复改
]


def main():
    rules = load_rules()
    assert rules, "hotwords.json 为空或不可读"
    bad = 0
    for src, want, want_fixes in CASES:
        got, fixes = normalize(src)
        pairs = [(f["from"], f["to"]) for f in fixes]
        ok = got == want and pairs == want_fixes
        bad += 0 if ok else 1
        print(("PASS " if ok else "FAIL ") + src + " -> " + got + " " + str(pairs))
    print("纠错层自测 " + ("全部通过" if not bad else str(bad) + " 条失败") + f"（词表 {len(rules)} 条）")
    raise SystemExit(1 if bad else 0)


if __name__ == "__main__":
    main()
