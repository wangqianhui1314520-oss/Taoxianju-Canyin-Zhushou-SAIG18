"""用 Windows 自带中文语音 Microsoft Huihui 合成 10 句题卡语音，作为本地 ASR 端到端测试素材。
仅测试用，不进入交付运行链路。输出 WAV 到 asr/_test_audio/。"""
import base64
import csv
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(__file__).resolve().parent / "_test_audio"
OUT.mkdir(exist_ok=True)

PS = r"""
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('Microsoft Huihui Desktop')
$s.Rate = 0
$s.SetOutputToWaveFile('{out}')
$s.Speak('{text}')
$s.Dispose()
Write-Output 'OK'
"""


def synth(key: str, text: str):
    wav = OUT / f"{key}.wav"
    if wav.exists():
        return wav
    ps = PS.format(out=str(wav).replace("'", "''"), text=text.replace("'", "''"))
    enc = base64.b64encode(ps.encode("utf-16-le")).decode()
    r = subprocess.run(["powershell", "-NoProfile", "-EncodedCommand", enc],
                       capture_output=True, text=True, errors="replace", timeout=120)
    if r.returncode != 0 or not wav.exists():
        raise RuntimeError(f"{key} synth failed: {r.stderr[:300]}")
    return wav


def main():
    qs = list(csv.reader(open(ROOT / "验收素材/语音题.csv", encoding="utf-8-sig")))[1:]
    for row in qs:
        f = synth(row[0], row[1])
        print(f.name, f.stat().st_size)


if __name__ == "__main__":
    sys.exit(main())
