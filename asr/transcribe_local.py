"""#18 本地 ASR：音频文件 -> 中文转写。用 sherpa-onnx（SenseVoice 或 Paraformer），音频不出本机。
用法: python transcribe_local.py <audio_file> [model_dir]
输出: 一行 JSON {"text": "...", "ms": ...}。失败时 stderr 报错并退出非 0。"""
import json
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODELS = HERE.parent.parent.parent / "_github参考" / "models"

from normalize_text import normalize  # 同音纠错（词表见 hotwords.json）


def default_model():
    for name, files in (("sensevoice", "model.int8.onnx"), ("paraformer-zh-small", "model.int8.onnx")):
        d = MODELS / name
        if (d / files).exists():
            return d
    return MODELS / "sensevoice"


def to_wav(src: Path) -> Path:
    """任意音频(webm/mp3/m4a/wav) -> 16k 单声道 16bit wav，供 sherpa-onnx 读取。"""
    out = src.with_suffix(".asr16k.wav")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(src),
                    "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", str(out)], check=True)
    return out


def build_recognizer(model_dir: Path):
    import sherpa_onnx
    model = model_dir / "model.int8.onnx"
    tokens = model_dir / "tokens.txt"
    name = model_dir.name.lower()
    if "paraformer" in name:
        return sherpa_onnx.OfflineRecognizer.from_paraformer(
            paraformer=str(model), tokens=str(tokens), num_threads=2,
            sample_rate=16000, feature_dim=80, decoding_method="greedy_search", debug=False)
    return sherpa_onnx.OfflineRecognizer.from_sense_voice(
        model=str(model), tokens=str(tokens), num_threads=2,
        use_itn=True, language="zh", debug=False)


def model_label(model_dir: Path) -> str:
    n = model_dir.name.lower()
    if "sense" in n:
        return "SenseVoice-Small · 离线 int8"
    if "paraformer" in n:
        return "Paraformer-zh-small · 离线 int8"
    return model_dir.name


def transcribe(audio: Path, model_dir: Path):
    import numpy as np
    import wave
    wav = to_wav(audio)
    with wave.open(str(wav), "rb") as f:
        sr = f.getframerate()
        samples = np.frombuffer(f.readframes(f.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    rec = build_recognizer(model_dir)
    s = rec.create_stream()
    s.accept_waveform(sr, samples)
    t0 = time.time()
    rec.decode_stream(s)
    raw = (s.result.text or "").strip()
    text, fixes = normalize(raw)
    return {"text": text, "raw": raw, "fixes": fixes,
            "ms": int((time.time() - t0) * 1000), "model": model_label(model_dir)}


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("usage: transcribe_local.py <audio> [model_dir]", file=sys.stderr)
        sys.exit(2)
    audio = Path(sys.argv[1])
    model_dir = Path(sys.argv[2]) if len(sys.argv) > 2 else default_model()
    try:
        result = transcribe(audio, model_dir)
        print(json.dumps(result, ensure_ascii=False))
    except Exception as e:  # noqa
        print(f"ASR error: {e}", file=sys.stderr)
        sys.exit(1)
