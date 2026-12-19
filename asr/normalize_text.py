"""#18 转写纠错：按本店词表把 ASR 同音错字归一。
只改「用于显示与解析」的文本；原始转写 raw 与每处纠正 fixes 一并返回，供店主核对。
不猜数量、不改数字、不改单位——只替换词表里写死的错字。"""
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
HOTWORDS = HERE / "hotwords.json"

# 只在「卖了…」语境里把误识的「万」改回「碗」（SenseVoice 偶发：总共卖了76万 → 76碗）；不碰金额里的万
REGEX_RULES = [
    (re.compile(r"(卖(?:了|出)?\s*)(\d+(?:\.\d+)?|[零〇一二两三四五六七八九十百]+)\s*万"),
     lambda m: m.group(1) + m.group(2) + "碗"),
]


def load_rules():
    if not HOTWORDS.exists():
        return {}
    data = json.loads(HOTWORDS.read_text(encoding="utf-8"))
    return {k: v for k, v in data.items() if not k.startswith("_")}


def normalize(text: str):
    """返回 (纠正后文本, [{from,to,count}])。长词优先，避免「鱼子面」被「鱼子」先吃掉。"""
    rules = load_rules()
    out = text or ""
    fixes = []
    for wrong in sorted(rules, key=len, reverse=True):
        if wrong and wrong in out:
            n = out.count(wrong)
            out = out.replace(wrong, rules[wrong])
            fixes.append({"from": wrong, "to": rules[wrong], "count": n})
    for pat, repl in REGEX_RULES:
        for m in pat.finditer(out):
            fixes.append({"from": m.group(0), "to": repl(m), "count": 1})
        out = pat.sub(repl, out)
    return out, fixes


if __name__ == "__main__":
    import sys
    src = sys.argv[1] if len(sys.argv) > 1 else "今天鱼子面一共卖了八十碗，进鸡蛋花了四十六块。"
    fixed, fx = normalize(src)
    print(json.dumps({"raw": src, "text": fixed, "fixes": fx}, ensure_ascii=False))
