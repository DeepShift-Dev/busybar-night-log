#!/usr/bin/env python3
"""
Builds the README's picture, media/night-log.png, from the catalog screenshots in screenshots/, in the order
catalog.json lists them (the front display at 8x, two to a row, then the back display at 4x), each with a caption.

    python3 tools/readme_picture.py        # needs Pillow: python3 -m pip install Pillow
"""

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent

CAPTIONS = {
    "front-1.png": "Morning: the count, the night's line, the longest stretch in gold",
    "front-2.png": "Hold OK: pick a night by its date, turning the wheel",
    "front-3.png": "At night: the line from bedtime to wake time",
    "front-4.png": "Just after a press: turn to say what woke you",
    "front-5.png": "The night's pages: what woke you, with the date",
    "front-6.png": "...and when you were in bed",
    "back-1.png": "The back display: the whole report of the night",
    "back-2.png": "Beside the two weeks' pages: their chart",
}

PAD, GAP, CAPTION = 16, 16, 22
BG, FG = (30, 30, 34), (225, 225, 228)
# The back display's right 12 px are the firmware's status bar: cut off.
BACK_SHOWN = 148


def font():
    for path in ("/System/Library/Fonts/Helvetica.ttc", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(path, 15)
        except OSError:
            continue
    return ImageFont.load_default()


def scaled(path):
    im = Image.open(path).convert("RGB")
    if im.width == 160:
        im = im.crop((0, 0, BACK_SHOWN, im.height))
        return im.resize((im.width * 4, im.height * 4), Image.NEAREST)
    return im.resize((im.width * 8, im.height * 8), Image.NEAREST)


def main():
    catalog = json.loads((ROOT / "catalog.json").read_text())
    shots = catalog.get("screenshots", []) + catalog.get("back_screenshots", [])
    items = [(CAPTIONS.get(Path(s).name, ""), scaled(ROOT / s)) for s in shots]
    column = max(im.width for _, im in items)
    rows = []
    fronts = [item for item in items if item[1].height == 128]
    backs = [item for item in items if item[1].height != 128]
    for group in (fronts, backs):
        for i in range(0, len(group), 2):
            rows.append(group[i:i + 2])
    width = PAD * 2 + column * 2 + GAP
    height = PAD + sum(CAPTION + max(im.height for _, im in row) + GAP for row in rows) - GAP + PAD
    sheet = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(sheet)
    caption_font = font()
    y = PAD
    for row in rows:
        for i, (caption, im) in enumerate(row):
            x = PAD + i * (column + GAP)
            draw.text((x, y), caption, fill=FG, font=caption_font)
            sheet.paste(im, (x, y + CAPTION))
        y += CAPTION + max(im.height for _, im in row) + GAP
    out = ROOT / "media" / "night-log.png"
    sheet.save(out)
    print(out.relative_to(ROOT), sheet.size)


if __name__ == "__main__":
    main()
