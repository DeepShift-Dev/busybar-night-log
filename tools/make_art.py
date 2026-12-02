#!/usr/bin/env python3
"""
Draws Night Log's animations, every .anim under src/animations, and its two app icons in src/appmeta.

    python3 tools/make_art.py [--sheets <folder>] [--no-pack]

Every picture is drawn here, pixel by pixel, and loops without a seam. The frames are packed with the BUSY Bar
firmware's own encoder, scripts/seq2anim.py of github.com/busy-app/busybar-firmware: the script finds a clone of that
repository beside the app's folder (../busybar-firmware), or wherever BUSY_FIRMWARE_SCRIPTS points (its scripts
folder). It needs Pillow; --no-pack only draws, without the encoder.

--sheets also writes each animation as one enlarged picture, a frame after another, and the icons enlarged, to look
at without a bar. The icons need no encoder: they are written on every run.

The icons are 12x14, for the day's pages and the cards. The pictures of buttons (press, hold, holdok, wheel) use
the shapes of the bar's own buttons, from the shared patterns in the BUSY Bar contest workspace (.tools/button_glyphs.py), in the shared
colours and places of every app's tip cards (src/buttons.ts has the same pictures standing still, for the night).
`ripple` is the one picture of the night: a soft ring that spreads from a new tick on the night line and fades, in
the night's deep amber, played once.

The app icons follow BUSY's rules for the menu: the front one (8x8) is the moon of the app's night over the night
line, with an amber wake-up tick standing on it, every colour in three tones lit from the top right, on a clear
background; the back one (11x11) is the same shape in one colour, #888888, with no shading.
"""

import json
import math
import os
import sys
import tempfile
import types
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
APP = HERE.parent
ENCODER = Path(os.environ.get("BUSY_FIRMWARE_SCRIPTS", APP.parent / "busybar-firmware/scripts"))
OUT = APP / "src/animations"

FPS = 25
WIDTH, HEIGHT = 12, 14

CLEAR = (0, 0, 0, 0)
COLORS = {
    "W": "#FFFFFF", "w": "#8890A8", "M": "#C8D0FF", "m": "#7078B8", "n": "#3C4078",
    "Y": "#FFD040", "y": "#FF9A20", "o": "#B05010", "H": "#384060",
    "A": "#FFB020", "a": "#A06010", "d": "#503008",
    "S": "#A0A8B8", "s": "#505868",
    "B": "#60B0FF", "b": "#3070C0", "P": "#FF80C0", "p": "#B04880",
    "G": "#50E080", "g": "#208840",
    "R": "#902808", "r": "#5A1800", "q": "#2C0C00",
    # The buttons' shared colours, as on every app's tip cards: the grey body, and a lighter grey for a mark's tail
    # (white "W" is a lit part, amber "A" a hold).
    "E": "#B0B0B0", "e": "#D8D8D8",
}


def color(letter):
    h = COLORS[letter].lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)


class Frame:
    """One frame: a grid of letters, '.' for nothing."""

    def __init__(self, width=WIDTH, height=HEIGHT):
        self.width, self.height = width, height
        self.cells = [["."] * width for _ in range(height)]

    def dot(self, x, y, letter):
        x, y = int(round(x)), int(round(y))
        if 0 <= x < self.width and 0 <= y < self.height:
            self.cells[y][x] = letter
        return self

    def rows(self, text, dx=0, dy=0):
        """Paints a picture written as rows of letters; '.' leaves what is there."""
        for y, row in enumerate(text.strip("\n").split("\n")):
            for x, letter in enumerate(row):
                if letter != ".":
                    self.dot(x + dx, y + dy, letter)
        return self

    def image(self):
        im = Image.new("RGBA", (self.width, self.height), CLEAR)
        for y, row in enumerate(self.cells):
            for x, letter in enumerate(row):
                if letter != ".":
                    im.putpixel((x, y), color(letter))
        return im


def whole(frames):
    return frames, [("all", 0, len(frames) - 1)]


# ---------------------------------------------------------------- the moon: a crescent, stars twinkling in turn

MOON_ROWS = """
....MMM.....
..MMMm......
.MMMm.......
.MMm........
MMMm........
MMMm........
MMMm........
MMMm........
.MMMm.......
.MMMMm......
..MMMMMm..m.
...MMMMMMm..
.....MMM....
"""

STARS = [(8, 2, 0), (10, 6, 16), (6, 5, 32)]


def moon():
    frames = []
    for t in range(48):
        f = Frame().rows(MOON_ROWS, 0, 1)
        for x, y, start in STARS:
            phase = (t - start) % 48
            if phase < 4 or 12 <= phase < 16:
                f.dot(x, y, "w")
            elif phase < 12:
                f.dot(x, y, "W")
                if 5 <= phase < 10:
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        f.dot(x + dx, y + dy, "w")
        frames.append(f)
    return whole(frames)


# ---------------------------------------------------------------- the sun coming up over the horizon, then shining

def sun():
    frames = []
    for t in range(75):
        f = Frame()
        rise = min(1.0, t / 24)
        cy = 13 - rise * 7
        for y in range(HEIGHT):
            for x in range(WIDTH):
                d = math.hypot(x - 5.5, y - cy)
                if y <= 10:
                    if d < 3.2:
                        f.dot(x, y, "Y")
                    elif d < 4.1:
                        f.dot(x, y, "y")
        if t >= 24:
            # Rays turn slowly once it is up.
            for i in range(8):
                a = (i / 8) * 2 * math.pi + (t - 24) * 0.06
                for r in (5.2, 6.1):
                    x, y = 5.5 + math.cos(a) * r, cy + math.sin(a) * r
                    if y <= 10:
                        f.dot(x, y, "y" if r < 6 else "o")
        for x in range(WIDTH):
            f.dot(x, 11, "H")
        frames.append(f)
    return whole(frames)


# ---------------------------------------------------------------- the buttons, as they look from above
#
# The BUSY Bar's own buttons, copied from the shared patterns in the BUSY Bar contest workspace (.tools/button_glyphs.py) (Nov 26, 2026), so
# that a picture of a button matches the button: Start/Pause is a wide rounded plate (the real plate seen from above,
# never a play triangle on a square), and OK is the round wheel, a ring around a knob. In the patterns '#' is the
# body and 'o' the wheel's centre. Each animation rests on the shared still picture for its button (src/buttons.ts:
# grey #B0B0B0, white where lit, amber #FFB020 for a hold) and moves only to show the action. A pressed Start/Pause
# is drawn lit and one pixel lower, as in every app of the set; a held one amber and one lower.

START_12 = """
..########..
.##########.
############
############
############
"""

OK_11 = """
...#####...
..#.....#..
.#.......#.
#...ooo...#
#..ooooo..#
#..ooooo..#
#..ooooo..#
#...ooo...#
.#.......#.
..#.....#..
...#####...
"""

START_AT_REST = {"#": "E"}
START_PRESSED = {"#": "W"}
START_HELD = {"#": "A"}
OK_AT_REST = {"#": "E", "o": "E"}
OK_HELD = {"#": "E", "o": "A"}
OK_TURNED = {"#": "W", "o": "E"}

# Where the buttons sit in a 12x14 icon, drawn at x 1, y 1 of the display: the plate's top row at rest (pressed, it is
# one lower) and the wheel's top, so that both are where every app's tip cards put them (plate x 1, y 5; wheel x 1,
# y 2). The plate is five rows deep (the real one is about two and a half times wider than it is deep).
START_TOP = 4
OK_TOP = 1


def glyph(frame, pattern, dx, dy, colors):
    """Paints a button pattern, its letters turned into this app's colours."""
    for y, row in enumerate(pattern.strip("\n").split("\n")):
        for x, letter in enumerate(row):
            if letter in colors:
                frame.dot(x + dx, y + dy, colors[letter])
    return frame


def hold_bar(frame, filled, length, row=13):
    """The bar a hold fills, one pixel high, on the icon's last row: a row clear of the wheel above it."""
    for x in range(length):
        frame.dot(x + (WIDTH - length) // 2, row, "A" if x < filled else "d")


def press():
    """Start/Pause pressed: the grey plate goes down a pixel and lights white, then comes back up."""
    frames = []
    for t in range(40):
        down = 8 <= t < 16
        frames.append(glyph(Frame(), START_12, 0, START_TOP + (1 if down else 0), START_PRESSED if down else START_AT_REST))
    return whole(frames)


def hold():
    """Start/Pause held: the grey plate goes down and stays amber while a bar fills under it."""
    frames = []
    for t in range(50):
        f = Frame()
        held = t >= 4
        glyph(f, START_12, 0, START_TOP + (1 if held else 0), START_HELD if held else START_AT_REST)
        hold_bar(f, max(0, min(10, (t - 4) // 3)), 10)
        frames.append(f)
    return whole(frames)


def hold_ok():
    """OK held: the grey wheel's centre lights amber while a bar fills under it."""
    frames = []
    for t in range(50):
        f = Frame()
        held = t >= 4
        glyph(f, OK_11, 0, OK_TOP, OK_HELD if held else OK_AT_REST)
        hold_bar(f, max(0, min(10, (t - 4) // 3)), 10)
        frames.append(f)
    return whole(frames)


def ring_cells(pattern):
    """The cells of a wheel's ring, clockwise from the top: the path of the mark that shows a turn."""
    rows = pattern.strip("\n").split("\n")
    middle = (len(rows[0]) - 1) / 2
    cells = [(x, y) for y, row in enumerate(rows) for x, letter in enumerate(row) if letter == "#"]
    return sorted(cells, key=lambda cell: math.atan2(cell[0] - middle, middle - cell[1]) % (2 * math.pi))


def wheel():
    """The wheel turned: a white ring round a grey centre, with a grey mark and a lighter tail running round it."""
    ring = ring_cells(OK_11)
    frames = []
    for t in range(len(ring) * 2):
        f = glyph(Frame(), OK_11, 0, OK_TOP, OK_TURNED)
        for back, letter in ((1, "e"), (0, "E")):
            x, y = ring[(t // 2 - back) % len(ring)]
            f.dot(x, y + OK_TOP, letter)
        frames.append(f)
    return whole(frames)


# ---------------------------------------------------------------- z's rising from the bottom left

Z_BIG = """
MMMMM
...M.
..M..
.M...
MMMMM
"""

Z_SMALL = """
mmmm
..m.
.m..
mmmm
"""


def zz():
    frames = []
    period = 60
    for t in range(period):
        f = Frame()
        for start, shape, x0 in ((0, Z_BIG, 0), (20, Z_SMALL, 5), (40, Z_SMALL, 7)):
            phase = (t - start) % period
            if phase < 42:
                y = 10 - phase / 42 * 11
                x = x0 + math.sin(phase / 7) * 1.0
                f.rows(shape, int(round(x)), int(round(y)))
        frames.append(f)
    return whole(frames)


# ---------------------------------------------------------------- an eye, blinking now and then

EYE_OPEN = """
...wwwwww...
.ww......ww.
w...BBBB...w
w..BBWBBB..w
w...BBBB...w
.ww......ww.
...wwwwww...
"""

EYE_HALF = """
............
...wwwwww...
.ww.BBBB.ww.
w..BBBBBB..w
.ww......ww.
...wwwwww...
"""

EYE_SHUT = """
............
............
............
wwwwwwwwwwww
.ww......ww.
"""


def eye():
    frames = []
    for t in range(60):
        f = Frame()
        if t in (40, 41, 46, 47):
            f.rows(EYE_HALF, 0, 4)
        elif 42 <= t <= 45:
            f.rows(EYE_SHUT, 0, 4)
        else:
            f.rows(EYE_OPEN, 0, 3)
            # The look moves a little.
            if 10 <= t < 25:
                f.cells[6][5] = "B"
                f.cells[6][6] = "W"
        frames.append(f)
    return whole(frames)


# ---------------------------------------------------------------- a question mark, nodding: what woke you

QUESTION = """
..AAAA..
.AAaaAA.
.a...AA.
....AAa.
...AAa..
...AA...
...aa...
........
...AA...
...aa...
"""


def why():
    frames = []
    for t in range(48):
        f = Frame()
        f.rows(QUESTION, 2, 2 - (1 if 24 <= t < 36 else 0))
        frames.append(f)
    return whole(frames)


# ---------------------------------------------------------------- the night line, filling, a tick at each wake-up

LINE_TICKS = (3, 7)


def line():
    """The tip about the line: it fills from bedtime to wake time, and a tick stands up where a wake-up was."""
    frames = []
    for t in range(60):
        f = Frame()
        head = min(11, t // 4)
        for x in range(WIDTH):
            f.dot(x, 8, "H")
            if x % 4 == 1:
                f.dot(x, 9, "H")
        for x in LINE_TICKS:
            if head >= x:
                f.dot(x, 6, "A")
                f.dot(x, 7, "A")
        if t < 48:
            for y in (6, 7, 8):
                f.dot(head, y, "W")
        frames.append(f)
    return whole(frames)


# ---------------------------------------------------------------- a line with a gap in it, the gap blinking

def gap():
    frames = []
    for t in range(40):
        f = Frame()
        for x in range(WIDTH):
            if 4 <= x <= 7:
                if (t // 10) % 2 == 0:
                    f.dot(x, 8, "a")
            else:
                f.dot(x, 8, "S")
        for x in (3, 8):
            f.dot(x, 6, "S")
            f.dot(x, 7, "S")
        frames.append(f)
    return whole(frames)


# ---------------------------------------------------------------- bars growing, a week of nights

BARS = [3, 6, 2, 8, 4, 5]


def chart():
    frames = []
    for t in range(56):
        f = Frame()
        for i, height in enumerate(BARS):
            grow = max(0.0, min(1.0, (t - i * 3) / 12))
            shrink = max(0.0, min(1.0, (t - 44) / 10))
            h = int(round(height * grow * (1 - shrink)))
            x = 1 + i * 2
            for y in range(12 - h, 12):
                f.dot(x, y, "B" if i != 3 else "A")
        for x in range(WIDTH):
            f.dot(x, 12, "s")
        frames.append(f)
    return whole(frames)


# ---------------------------------------------------------------- the night's ripple: once, dim

def ripple():
    w, h = 9, 6
    frames = []
    cx, cy = 4, 5
    for t in range(18):
        f = Frame(w, h)
        r = 0.6 + t * 0.32
        fade = t / 17
        letter = "R" if fade < 0.35 else "r" if fade < 0.7 else "q"
        for i in range(48):
            a = math.pi + i / 47 * math.pi
            f.dot(cx + math.cos(a) * r * 1.3, cy + math.sin(a) * r, letter)
        if t < 6:
            f.dot(cx, cy, "R")
            f.dot(cx, cy - 1, "r")
        frames.append(f)
    frames.append(Frame(w, h))
    return whole(frames)


# ---------------------------------------------------------------- the app's icons

ICON_COLORS = {
    "H": "#ECF0FF", "M": "#A0ACF0", "m": "#505AA8",  # the moon: highlight, base, shadow
    "A": "#FFE080", "a": "#F0A020", "d": "#985808",  # the amber wake-up tick
    "L": "#A8B4CC", "l": "#687490", "k": "#3C445C",  # the night line, slate
}

ICON_FRONT = """
..HH....
.MHH....
mMM.....
mMM.....
.mMM..A.
..mm..a.
......d.
klllllLL
"""

ICON_BACK = """
....###....
..####.....
.####......
####.......
####.......
####.......
.####......
..####..#..
....###.#..
........#..
###########
"""

BACK_GRAY = 0x88


def icons():
    """The two icons as pictures: front RGBA, back gray and alpha. Every pixel is fully opaque or fully clear."""
    rows = ICON_FRONT.strip("\n").split("\n")
    front = Image.new("RGBA", (8, 8), CLEAR)
    for y, row in enumerate(rows):
        for x, letter in enumerate(row):
            if letter != ".":
                h = ICON_COLORS[letter].lstrip("#")
                front.putpixel((x, y), (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255))
    rows = ICON_BACK.strip("\n").split("\n")
    back = Image.new("LA", (11, 11), (0, 0))
    for y, row in enumerate(rows):
        for x, letter in enumerate(row):
            if letter == "#":
                back.putpixel((x, y), (BACK_GRAY, 255))
    return front, back


def save_icons(sheets):
    front, back = icons()
    folder = APP / "src/appmeta"
    front.save(folder / "icon_front_8x8.png")
    back.save(folder / "icon_back_11x11.png")
    print("  src/appmeta/icon_front_8x8.png, src/appmeta/icon_back_11x11.png")
    if sheets:
        sheets.mkdir(parents=True, exist_ok=True)
        front.resize((64, 64), Image.NEAREST).save(sheets / "icon_front.png")
        back.convert("RGBA").resize((88, 88), Image.NEAREST).save(sheets / "icon_back.png")


ANIMATIONS = {
    "moon": moon, "sun": sun, "press": press, "wheel": wheel, "hold": hold, "holdok": hold_ok,
    "zz": zz, "eye": eye, "why": why, "line": line, "gap": gap, "chart": chart, "ripple": ripple,
}

# ---------------------------------------------------------------- packing


def encoder():
    """The firmware's converter. Its command line part wants colorlog, which the converter itself does not use."""
    sys.modules.setdefault("colorlog", types.ModuleType("colorlog"))
    sys.path.insert(0, str(ENCODER))
    try:
        from seq2anim import BSBAnimConverter
    except ImportError as e:
        raise SystemExit(f"The firmware's encoder was not found in {ENCODER} ({e}). Set BUSY_FIRMWARE_SCRIPTS.")
    return BSBAnimConverter()


def save_anim(convert, name, frames, sections):
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{name}.anim"
    with tempfile.TemporaryDirectory(prefix="night-log-art-") as tmp:
        folder = Path(tmp)
        for i, frame in enumerate(frames):
            frame.image().save(folder / f"frame_{i}.png")
        meta = {"fps": FPS, "color_mode": "argb8888", "sections": [{"name": n, "start": a, "end": b} for n, a, b in sections]}
        (folder / "meta.json").write_text(json.dumps(meta))
        convert.convert_dir(folder, path)
    print(f"  {path.relative_to(APP)}: {len(frames)} frames, {path.stat().st_size} bytes")


def save_sheet(folder, name, frames, scale=8, step=2):
    """Every `step`-th frame side by side on black, enlarged."""
    shown = frames[::step]
    w, h = frames[0].width, frames[0].height
    per_row = 12
    rows = math.ceil(len(shown) / per_row)
    sheet = Image.new("RGBA", (per_row * (w + 1) * scale, rows * (h + 1) * scale), (0, 0, 0, 255))
    for i, frame in enumerate(shown):
        im = frame.image().resize((w * scale, h * scale), Image.NEAREST)
        sheet.alpha_composite(im, ((i % per_row) * (w + 1) * scale, (i // per_row) * (h + 1) * scale))
    folder.mkdir(parents=True, exist_ok=True)
    sheet.save(folder / f"{name}.png")


def main():
    args = sys.argv[1:]
    sheets = Path(args[args.index("--sheets") + 1]) if "--sheets" in args else None
    convert = None if "--no-pack" in args else encoder()
    save_icons(sheets)
    for name, draw in ANIMATIONS.items():
        frames, sections = draw()
        if convert is not None:
            save_anim(convert, name, frames, sections)
        if sheets:
            save_sheet(sheets, name, frames)


if __name__ == "__main__":
    main()
