"""Generate synchronized campaign narration with the local AivisSpeech engine."""

import io
import re
import subprocess
from pathlib import Path

import imageio_ffmpeg
import numpy as np
import soundfile as sf

from generate_aivis_orders import synthesize

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src/assets/audio/aivis-movies"
SPEAKER = 1310138977
RATE = 24000
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
READINGS = {
    "宮古": "みやこ", "港長": "こうちょう", "船の灯": "船のあかり",
    "玄界灘": "げんかいなだ", "鳴門": "なると", "七時": "しちじ",
    "紀伊水道": "きいすいどう", "四分後": "よんぷんご", "浮標": "ふひょう",
    "対馬沖": "つしまおき", "疾風": "はやて", "八重": "やえ", "凪": "なぎ",
    "天蓋": "てんがい", "灯が": "あかりが", "敵旗艦": "てききかん",
}


def narrate(text, seconds):
    for word, reading in READINGS.items():
        text = text.replace(word, reading)
    wav = synthesize(SPEAKER, text, speedScale=1.06, outputSamplingRate=RATE,
                     prePhonemeLength=0.07, postPhonemeLength=0.1)
    duration = sf.info(io.BytesIO(wav)).duration
    tempo = max(1, duration / seconds)
    audio = subprocess.check_output([
        FFMPEG, "-v", "error", "-i", "pipe:0", "-af", f"atempo={tempo:.5f}",
        "-ar", str(RATE), "-ac", "1", "-f", "f32le", "pipe:1",
    ], input=wav)
    samples = np.frombuffer(audio, dtype="<f4")
    if not 0.5 < len(samples) / RATE < seconds + 0.1 or np.max(abs(samples)) < .01:
        raise ValueError(f"Check narration for {text}")
    print(text, round(len(samples) / RATE, 2), flush=True)
    return samples


def generate():
    source = (ROOT / "src/game/data/campaign-movies.ts").read_text(encoding="utf-8")
    lines = re.findall(r"^    '([^']+)',", source, re.MULTILINE)
    if len(lines) != 18:
        raise ValueError("Expected three captions in each of six movies")
    OUT.mkdir(exist_ok=True)
    for phase in range(6):
        track = np.zeros(14 * RATE, dtype=np.float32)
        for index, (start, limit) in enumerate([(0.2, 4.1), (4.7, 4.6), (9.7, 4.1)]):
            line = narrate(lines[phase * 3 + index], limit)
            pos = round(start * RATE)
            track[pos:pos + len(line)] = line
        wav = io.BytesIO()
        sf.write(wav, track * (.91 / np.max(abs(track))), RATE, format="WAV")
        subprocess.run([FFMPEG, "-v", "error", "-y", "-i", "pipe:0",
                        "-b:a", "96k", str(OUT / f"movie-{phase + 1}.mp3")],
                       input=wav.getvalue(), check=True)


if __name__ == "__main__":
    generate()
