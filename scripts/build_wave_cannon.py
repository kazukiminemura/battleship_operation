"""Render the isolated wave cannon. Run with Python 3, NumPy and SciPy."""

from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

RATE = 32000
RNG = np.random.default_rng(460)
DEST = Path(__file__).resolve().parents[1] / "src/assets/audio/energy"


def ramp(v):
    x = np.clip(v, 0, 1)
    return x * x * (3 - 2 * x)


def phase(hz):
    return np.cumsum(hz) * (2 * np.pi / RATE)


def band(t, low, high):
    sos = butter(3, [low, high], fs=RATE, btype="bandpass", output="sos")
    n = sosfilt(sos, RNG.standard_normal(len(t)))
    return n / n.std()


def charge():
    t = np.arange(round(1.2 * RATE)) / RATE
    x = t / 1.095
    pulse = 0.64 + 0.36 * np.sin(phase(3 + 24 * x**3))
    core = phase(31 + 24 * x**2)
    reactor = (
        0.5 * np.sin(core) + 0.21 * np.sin(core * 2.013) + 0.092 * band(t, 28, 98)
    )
    field = phase(95 + 1420 * x**3)
    coil = np.sin(field + 0.54 * np.sin(2.02 * field)) + 0.47 * np.sin(1.014 * field)
    rise = (
        reactor * (0.4 + x * 0.63) * pulse
        + 0.21 * x**1.7 * coil
        + 0.042 * band(t, 1200, 4900) * x**3
    )
    # The last 85 ms contain true silence, including the reactor.
    return 0.87 * np.tanh(rise * 1.65) * ramp(t / 0.045) * ramp((1.115 - t) / 0.024)


def layer(name, length):
    rate, samples = wavfile.read(DEST / name)
    if rate != RATE or samples.ndim != 1:
        raise ValueError("Expected 32 kHz mono impact layer")
    return np.pad(samples / 32768, (0, length - len(samples)))


def discharge():
    t = np.arange(round(5.8 * RATE)) / RATE
    # The pressure front collapses into a much longer, moving plasma column.
    punch = np.sin(phase(35 + 134 * np.exp(-t / 0.036))) * np.exp(-t / 0.29)
    impact = 1.36 * punch + 0.43 * band(t, 1800, 6200) * np.exp(-t / 0.025)
    sustain = (1 - 0.65 * ramp((t - 1.02) / 0.47)) * np.exp(-t / 2.05)
    pulse = 0.82 + 0.12 * np.sin(phase(21 - 16 * ramp(t / 2))) + 0.06 * np.sin(t * 32)
    core = phase(37 + 13 * np.exp(-t / 0.87) - 12 * ramp(t / 4.7))
    bass = 0.41 * np.sin(core) + 0.26 * np.sin(core * 1.991) + 0.24 * band(t, 27, 93)
    plasma = 0.19 * band(t, 95, 560) + 0.078 * band(t, 1100, 4800)
    field = phase(
        134
        + 920 * np.exp(-t / 0.23)
        + 560 * (1 - ramp((t - 0.98) / 1.58))
        + 8 * np.sin(49 * t)
    )
    ring = np.sin(field + 0.64 * np.sin(2.01 * field)) + 0.4 * np.sin(1.007 * field)
    stream = (plasma + 0.085 * ring) * sustain * pulse
    tail = bass * np.exp(-t / 2.4) * (0.7 + 0.3 * pulse) + 0.038 * ring * np.exp(
        -t / 1.72
    )
    # Spread the initial recoil across the sustained turbulent beam.
    recoil = layer("recoil.wav", len(t))
    torrent = layer("torrent.wav", len(t))
    pressure = 1.15 * recoil + 1.7 * torrent + 0.52 * np.roll(torrent, round(0.14 * RATE))
    return (
        0.92
        * np.tanh(pressure + 0.88 * impact + 0.94 * stream + 1.08 * tail)
        * ramp(t / 0.0008)
        * ramp((5.8 - t) / 1.12)
    )


if __name__ == "__main__":
    DEST.mkdir(exist_ok=True)
    signal = np.concatenate((charge(), discharge()))
    wavfile.write(DEST / "wave-cannon.wav", RATE, np.rint(signal * 32767).astype("<i2"))
