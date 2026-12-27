"""Render the Japanese battle orders with the locally installed AivisSpeech Engine."""

import io
import json
import os
import sys
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import av


ROOT = Path(__file__).resolve().parents[1] / "src/assets/audio/aivis-orders"
ENGINE = os.environ.get("AIVIS_ENGINE_URL", "http://127.0.0.1:10101")
SPEAKER = 1310138976


def post(path, params, body=None):
    data = b"" if body is None else json.dumps(body).encode()
    request = Request(f"{ENGINE}/{path}?{urlencode(params)}", data=data,
                      headers={"Content-Type": "application/json"})
    with urlopen(request, timeout=120) as response:
        return response.read()


def synthesize(speaker, text, **settings):
    query = json.loads(post("audio_query", {"speaker": speaker, "text": text}))
    query.update(pitchScale=-0.02, intonationScale=1.08, **settings)
    return post("synthesis", {"speaker": speaker}, query)


def render(order):
    wav = synthesize(SPEAKER, order["text"], speedScale=1.08, volumeScale=1)
    output = io.BytesIO()
    with av.open(io.BytesIO(wav)) as source, av.open(output, "w", format="mp3") as target:
        stream = target.add_stream("libmp3lame", rate=24000)
        stream.layout = "mono"
        stream.bit_rate = 80000
        for frame in source.decode(audio=0):
            target.mux(stream.encode(frame))
        target.mux(stream.encode())
    path = ROOT / (order["id"] + ".mp3")
    path.write_bytes(output.getvalue())
    print(path.name, path.stat().st_size, flush=True)


if __name__ == "__main__":
    for order in json.loads((ROOT / "orders.json").read_text(encoding="utf-8")):
        if len(sys.argv) == 1 or order["id"] in sys.argv[1:]:
            render(order)
