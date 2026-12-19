"""#18 端到端：合成语音 WAV -> 本地 ASR 转写 -> 本地解析 -> 对照标准答案（逐字段）。
说明：用 Windows 中文语音合成代替真机人声，仅验证链路与解析；真机验收仍需现场另测。"""
import csv
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))

from parse_local import parse  # noqa: E402
from test_parse_local import expected_rows, norm  # noqa: E402

WAVS = HERE / "_test_audio"


def transcribe(wav: Path):
    r = subprocess.run([sys.executable, "-X", "utf8", str(HERE / "transcribe_local.py"), str(wav)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=180)
    if r.returncode != 0:
        raise RuntimeError(r.stderr[-300:])
    return json.loads(r.stdout.strip().splitlines()[-1])


def main():
    qs = list(csv.reader(open(ROOT / "验收素材/语音题.csv", encoding="utf-8-sig")))[1:]
    exp = expected_rows()
    passed = 0
    results = []
    for row in qs:
        key, want_text = row[0], row[1]
        wav = WAVS / f"{key}.wav"
        if not wav.exists():
            print(f"{key} SKIP 无音频 {wav}")
            continue
        tr = transcribe(wav)
        text = tr["text"]
        got = norm(parse(text))
        want = exp[key]
        ok = got == want
        passed += ok
        results.append(dict(key=key, asr=text, ms=tr["ms"], pass_=ok))
        print(f"{key} {'PASS' if ok else 'FAIL'}  [{tr['ms']}ms] {text}")
        if not ok:
            print("   got :", got)
            print("   want:", want)
    # 转写文本与标准题面的字面一致数（口语 ASR 同音字不算错，字段为准）
    exact_text = sum(1 for row, r in zip(qs, results) if row[1].rstrip("。") == r["asr"].strip())
    print(f"\n字段准确 {passed}/{len(qs)}；转写字面与题面一致 {exact_text}/{len(qs)}")
    out = HERE / "_e2e_result.json"
    out.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0 if passed == len(qs) else 1


if __name__ == "__main__":
    sys.exit(main())
