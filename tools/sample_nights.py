#!/usr/bin/env python3
"""
Writes a sample of Night Log's saved data: two weeks of made-up nights, to try the morning pages and the back
display without waiting for real nights.

    python3 tools/sample_nights.py <out.json> [open|closed|empty] [--evening YYYY-MM-DD] [--offset 480]

  closed  thirteen past nights (one evening left out, as a night not logged), the last one the evening before
          --evening; nothing open. Open the app in the day to see them.
  open    the same, and the night of --evening open with three wake-ups (1:12, 3:40, 5:05): open the app before
          8:30 a.m. the next morning and hold Start/Pause for good morning.
  empty   nothing saved: the next launch is a first launch, with the hint cards.

--evening defaults to today; --offset is the bar's time zone offset in minutes (480 for UTC-8, as getTimezoneOffset
gives it). Write the file to the bar while the app is stopped:

    curl -X POST --data-binary @<out.json> \
      "http://127.0.0.1:8640/api/storage/write?path=/ext/apps_data/jsrunner/io.github.deepshift-dev.nightlog.localstorage.json"

The made-up nights are for trying the app only: write "empty" before logging real nights.
"""

import json
import random
import sys
from datetime import date


def main():
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    out = args[0]
    scenario = args[1] if len(args) > 1 and not args[1].startswith("--") else "open"
    evening = date.fromisoformat(args[args.index("--evening") + 1]) if "--evening" in args else date.today()
    off = int(args[args.index("--offset") + 1]) if "--offset" in args else 480
    if scenario == "empty":
        json.dump({"format_version": 1, "data": {}}, open(out, "w"))
        return
    today = (evening - date(1970, 1, 1)).days

    def at(d, hh, mm):
        """The moment hh:mm after the midnight that starts day d (hh past 23 runs into the next day)."""
        return d * 86400 + (hh * 60 + mm) * 60 + off * 60

    random.seed(7)
    nights = []
    for d in range(today - 13, today):
        if d == today - 9:
            continue
        wakes = []
        for _ in range(random.choice([0, 1, 1, 2, 2, 2, 3, 3, 4, 5])):
            t = at(d, random.choice([23, 24, 25, 26, 27, 28, 29]), random.randint(0, 59))
            back = t + random.randint(4, 30) * 60 if random.random() < 0.4 else 0
            wakes.append([t, off, random.choice([0, 1, 1, 1, 2, 3]), back])
        wakes.sort()
        lights_out = at(d, 22, random.randint(15, 59))
        up = at(d, 30, random.randint(10, 50))
        # [evening, offset, endOffset, lightsOut, up, closed, alive, wakes, gaps]: see src/store.ts.
        nights.append([d, off, off, lights_out, up, up, up, wakes, []])
    if scenario == "open":
        d = today
        wakes = [[at(d, 25, 12), off, 1, at(d, 25, 31)], [at(d, 27, 40), off, 1, 0], [at(d, 29, 5), off, 2, at(d, 29, 14)]]
        nights.append([d, off, off, at(d, 22, 41), 0, 0, at(d, 29, 14), wakes, []])
    log = {"v": 2, "nights": nights}
    json.dump({"format_version": 1, "data": {"log": json.dumps(log), "hint": "1", "light": ""}}, open(out, "w"))
    print(f"{len(nights)} nights written to {out}")


if __name__ == "__main__":
    main()
