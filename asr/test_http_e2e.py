"""#18 HTTP 端到端：WAV -> POST /api/transcribe -> POST /api/parse（带对账）-> 对照标准答案。
前置：本机 8720 服务已启动。"""
import csv
import json
import sys
from pathlib import Path

import requests

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
from test_parse_local import expected_rows  # noqa: E402

BASE = "http://127.0.0.1:8720"
WAVS = HERE / "_test_audio"


def to_norm(rows):
    return [dict(day=r["day"], kind=r["kind"], name=r["name"], mode=r["mode"],
                 qty=r["qty"], unit=r["unit"], cents=r["cents"]) for r in rows]


def main():
    qs = list(csv.reader(open(ROOT / "验收素材/语音题.csv", encoding="utf-8-sig")))[1:]
    exp = expected_rows()
    passed = 0
    for row in qs:
        key = row[0]
        wav = WAVS / f"{key}.wav"
        with open(wav, "rb") as f:
            r = requests.post(BASE + "/api/transcribe", files={"audio": (wav.name, f, "audio/wav")}, timeout=120)
        if r.status_code != 200:
            print(key, "ASR HTTP", r.status_code, r.text[:200])
            continue
        tr = r.json()
        r2 = requests.post(BASE + "/api/parse", json={"text": tr["text"]}, timeout=60)
        rows = r2.json().get("rows", [])
        got = to_norm(rows)
        ok = got == exp[key]
        passed += ok
        print(f"{key} {'PASS' if ok else 'FAIL'} [{tr.get('ms')}ms] {tr['text']}")
        if not ok:
            print("  got :", got)
            print("  want:", exp[key])
    print(f"\nHTTP 端到端字段准确 {passed}/{len(qs)}")
    return 0 if passed == len(qs) else 1


if __name__ == "__main__":
    sys.exit(main())
