#!/usr/bin/env python3
"""
Makes Night Log's sounds: every .snd under src/sounds.

    python3 tools/make_sounds.py

A .snd file is plain sound samples with no header: 16-bit, little-endian, one channel, 44100 a second (what the
BUSY Bar firmware's own converter, scripts/audio.py, writes). The sounds are simple tones, computed outright.

The app is silent unless "Tap sound" is on, and even then it must not wake anyone: so every sound here is
low and short, with soft edges. tap is a muffled tick for a wake-up logged; undo the same tick twice, falling;
morning two warm notes for good morning; edge a lower knock when the wheel turns past the first or last page.

Levels ("loud", the highest RMS over any 100 ms, from .tools/sound_levels.py): tap, undo and edge about -24 dBFS, in the
house range for sounds made in a dark bedroom (-26 to -20), soft but loud enough for the bar's small speaker (they
were near -32 at first, 19 dB under the bar's own volume click, and might not have been heard); morning about -20.
"""

import math
import struct
from pathlib import Path

RATE = 44100
OUT = Path(__file__).resolve().parent.parent / "src/sounds"


def knock(hz, seconds, volume):
    """A soft, damped knock: a low tone that dies away fast, with no click at the start."""
    count = int(RATE * seconds)
    fade_in = int(RATE * 0.006)
    out = []
    for i in range(count):
        envelope = min(1.0, i / fade_in) * math.exp(-9.0 * i / count)
        out.append(volume * envelope * math.sin(2 * math.pi * hz * i / RATE))
    return out


def chime(hz, seconds, volume):
    """A warm note with a slow start and a long fade."""
    count = int(RATE * seconds)
    fade_in = int(RATE * 0.03)
    out = []
    for i in range(count):
        envelope = min(1.0, i / fade_in) * math.exp(-3.5 * i / count)
        wave = math.sin(2 * math.pi * hz * i / RATE) + 0.2 * math.sin(4 * math.pi * hz * i / RATE)
        out.append(volume * envelope * wave / 1.2)
    return out


def at(parts):
    """Lays sounds on a timeline: parts are (start in seconds, samples)."""
    length = max(int(RATE * start) + len(samples) for start, samples in parts)
    out = [0.0] * length
    for start, samples in parts:
        offset = int(RATE * start)
        for i, value in enumerate(samples):
            out[offset + i] += value
    return out


SOUNDS = {
    "tap": knock(330.0, 0.09, 0.55),
    "undo": at([(0, knock(330.0, 0.07, 0.54)), (0.09, knock(247.0, 0.07, 0.54))]),
    "edge": knock(196.0, 0.1, 0.55),
    "morning": at([(0, chime(523.3, 0.5, 0.25)), (0.28, chime(659.3, 0.62, 0.25))]),
}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, samples in SOUNDS.items():
        data = b"".join(struct.pack("<h", int(max(-1.0, min(1.0, value)) * 32767)) for value in samples)
        (OUT / f"{name}.snd").write_bytes(data)
        print(f"  src/sounds/{name}.snd: {len(samples) / RATE:.2f} s, {len(data)} bytes")


if __name__ == "__main__":
    main()
