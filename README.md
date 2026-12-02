# Night Log

A bedside log of when and why you wake in the night, for the BUSY Bar, so you can see the patterns.

![Night Log: the night, and the morning after](media/night-log.png)

Woken again and again by a child, it is hard to remember the next morning how many times you got up, or when.
Leave Night Log open by the bed. When you wake, press Start/Pause (or OK): the time is logged at once,
silently, in a deep and dim red, and the display says so ("Logged 2:14"), then offers to note what woke you. A thin
line along the bottom of the display runs from your bedtime to your wake time and fills as the night goes, with a
tick for each wake-up, so one glance at 3 a.m. says where in the night you are. A faint "Start: log" above it says
which button to press; for half an hour after a wake-up it says "Hold OK: in bed" instead. In the morning, hold
Start/Pause: the night replays on its line, the count climbing as the ticks appear, the longest unbroken stretch in
gold. Then the night's pages cycle by themselves until Start/Pause stops them: the times you woke, the longest
stretch, when you were in bed, the time awake, what woke you, what the line's colours mean and the two weeks; the wheel
moves one page a turn. Each page about the night carries its date, small and dim at the top right ("Sun 29"). A
card among them says to hold OK to pick a night: the wheel goes through the nights saved by their dates ("Sat Nov 28,
5 wake-ups"), and Start/Pause or OK opens one. The back display holds the whole report of the night you are viewing:
the times you woke, the longest stretch, in bed, the time awake, what woke you, any gaps and the two weeks' average;
beside the pages about the two weeks it charts them.

It records presses and the times between them; it does not measure sleep. Everything stays on the bar: no
network, no account.

App id `io.github.deepshift-dev.nightlog`, category Utilities. Emulator-tested on firmware 1.5.1 and 1.4.1.

## Controls

| Control | At night | In the day |
|---|---|---|
| Start/Pause or OK | Log a wake-up: "Logged" and the time show at once (a second press within 2 minutes is the same one) | Start/Pause: stop the pages cycling ("Paused"), and start them again. OK: the first page, replaying the night, then the pages cycle again |
| Turn the wheel | Within 8 s of a press: what woke you (Child, Pets, Bathroom, Noise, Other, or your own words), then Undo (OK carries it out). Otherwise a dim look at the time and the count | One page a turn, either way, round past the first and last; the cycling goes on from the page turned to. In the night picker, one night a turn (clockwise newer), stopping at the newest and the oldest |
| Hold OK 1.5 s | Back in bed: how long the last wake-up lasted. The faint hint says so for half an hour after a wake-up; after that the app takes it you went back to bed, guessing no time awake | The night picker, on the night before the one shown: its date and count beside the turning wheel, its report on the back display. Start/Pause or OK opens it: it replays and its pages cycle |
| Hold Start/Pause 2 s | Good morning | Begin the night now (an early night, a nap) |
| Back | A card first; Back again leaves (a closed app logs nothing) | In the night picker, keep the night shown (the picker also puts itself away after 30 s alone). On an earlier night, back to last night; otherwise leave |

Six short cards on the first launch, in the order of a night: four show one control each, with a picture of its
button beside the words (in the day it moves to show the press, the hold or the turn; at night it stands still, no
brighter than the dim words), one says what the line shows (a tick for each wake-up), and the last says to leave the
app open all night. Each press moves on one card and does nothing else (so a sleepy
press never logs a wake-up by surprise), and Back puts them away. They count as seen only once they have
ended, and with **Show tips** on Always they show at every launch. A press held a little long is never lost: at
night the first touch logs, except where a hold means something else. OK while a wake-up is still open (its hold says
back in bed) and Start in the hour before wake time (its hold says good morning) wait until they are let go: a quick
press logs then, a hold shows its bar from the first moment and logs nothing, and a hold let go early says "Not
logged" and how long to hold. In the day, too, a hold let go early says how long to hold. The back display names the day's
controls in two lines, two to a line (no more fit): `START: PAUSE   OK: REPLAY` (`START: GO ON` while paused) and
`HOLD OK: PICK NIGHT   BACK: LEAVE` (`BACK: LAST NIGHT` on an earlier night); in the night picker
`TURN: PICK NIGHT   START: OPEN` and `OK: OPEN   BACK: CANCEL`; before the first night,
`HOLD START: BEGIN NIGHT   BACK: LEAVE`. At night it shows the night's line in
dim grey with three help lines under it, `START: LOG   OK: LOG   TURN: LOOK`, `HOLD START: GOOD MORNING` and
`HOLD OK: BACK IN BED   BACK: LEAVE` (just after a press, the first line becomes `OK: PICK   TURN: WHY OR UNDO`).
With **At night** on Nothing, both displays stay dark.

On the front display, wherever words name a control (`Start`, `OK`, `Back`, `Turn`, `Hold Start`, `Hold OK`), that
name is drawn in blue and the rest as before; at night the blue is dimmed to the light of the red words beside it.
With **Clock too**, a clock too wide to share the top row with "Hold OK: in bed" (before 1 a.m., or from 10 on a
24-hour clock) gives way to it until the reminder ends.

## Settings

Bedtime and wake time (pick-lists, every 15 minutes) are the two ends of the night line. **At night** picks
Line, Clock too (a small clock above the line) or Nothing. **Dim at night** sets the bar to its lowest brightness
while the night runs and puts the person's own setting back. **What woke you** takes up to five reasons of up to 8
letters (the bar's web page); left empty, they are Child, Pets, Bathroom, Noise and Other. **Tap sound** turns on the app's soft sounds (a click when a tap is logged, two notes at good morning, a
low note at the first and last page), and there is a 24-hour clock. **Show tips**: Once (the first time the app
opens) or Always. A change made in the web page shows within a few seconds.

## How it is built

```
src/
  main.ts       wires the parts together: which mode runs, when the app wakes, the settings, leaving
  night.ts      the night: the dark line, a press logs a wake-up, the words after a control, holds, Back's card
  morning.ts    the day: the night replaying on its line, the pages, the night picker, the day's cards
  input.ts      what a press means: first contact, a short press, a hold on its way and at its end, a press let go
  tagwindow.ts  the seconds after a press: logged, what woke you, then Undo (pure)
  hints.ts      when the first-launch tips show: one card per control, Back puts them away
  buttons.ts    pictures of the bar's buttons for the tips (the night's still ones, in its dim colours), and the
                names of controls in button blue
  nights.ts     the log and its rules, all pure: when a night begins and ends, what a press means, back in bed,
                lights out, the stretches between wake-ups, clock changes, the history, what happens on opening
  pages.ts      the day's pages, the nights to pick from, and the back display beside each (the night's report,
                wrapped to fit), worked out from the log (pure)
  views.ts      the front display: the night's line and words, a night's pages, cards
  back.ts       the back display: the night's line and help in dim grey; by day the night's report or the two
                weeks' chart, and help
  tips.ts       the tip cards: by day the button moving, at night still and dim
  draw.ts       the colours, the front's layout, and the elements every display is drawn with
  linepicture.ts  the night line painted as one small picture (pure)
  clock.ts      times kept as seconds plus the offset of the moment, and how they are written
  zone.ts       the bar's time zone offset, read from the bar itself
  store.ts      the saved format (compact, versioned) and its checks;  config.ts  the settings
  light.ts      dims the bar at night and puts its brightness back, even after a crash
  screen.ts     one request swaps the screen (the old elements moved off in it), one request in flight, only
                changed elements, large frames in parts (the front first), refusals waited out
  timer.ts      the one timer every part uses: it never clears a timer that has fired
  app.ts, sound.ts, widths.ts   what the modes share; the optional click; small-font widths
shared/
  device.ts     the app's own client for the bar: the eight calls it makes (see Memory)
```

The screen never shows the old frame and the new one together, nor a moment of neither: the elements a frame no
longer has go in the same draw request as the new ones, moved off the display, and are cleared after. A frame too
big for one request sends the front display's part first, so the front always changes in one request.

A control reaches `main.ts` as a bar event; `input.ts` turns it into an intent, and the running mode (`night.ts` or
`morning.ts`) acts on it: it asks `nights.ts` what the press, hold or turn means, saves through `main.ts`, and draws
what `views.ts` and `back.ts` make of the result. Every time is kept as seconds since 1970 together with the bar's time zone
offset at that moment, so a night across a clock change shows each time as the clock showed it while its durations
stay true. The night line is drawn as one small picture and redrawn once a minute; the replay changes only one or
two elements a frame.

Firmware 1.5.1 refuses an app's draws and clears while a BUSY or custom timer runs (its timer screen holds the
displays then). Night Log carries on: `screen.ts` keeps the newest frame and sends it again every 5 seconds, after a
clear and whole, until the bar takes it, without logging the expected refusals. This is checked against a stand-in
bar in `tools/screen.test.ts`.

## Memory

Night Log asks the bar for 176 KiB (`heap_size_kib`), measured, not guessed. The worst peak, with three weeks saved
and the newest night at the log's most wake-ups (40), every page, then the night begun from the day, was 144 KiB;
three weeks stepped back through night by night peak at 137 on firmware 1.5.1. A night with its morning takes 124 to
128 KiB on both 1.5.1 and 1.4.1, the day about 121, and a first launch with nothing saved about 91. Two things keep it there:

- **Its own small client** (`shared/device.ts`): the eight requests the app makes (draw, clear, settings, play and
  stop a sound, read and set the brightness, the bar's time), with plain `fetch`, under the device library's method names. The
  library's client loads every one of the bar's API calls and holds that code for the whole run; leaving it out
  saved about 45 KiB. The library is still used for its types.
- **One element per night line** (`src/linepicture.ts`): the bar keeps at most 100 elements for an app, on both
  displays together. Drawn mark by mark, a night of many wake-ups needed more than that and was refused; as one
  small XPM picture a line costs one element, however the night went.

## Tests

```sh
npm test          # the same as: sh tools/test.sh
```

The tests run in Node's own test runner (Node 22.18 or newer runs the TypeScript as it is; nothing to install).
`tools/rules.test.ts` checks the rules: evenings across midnight, merging presses, back in bed, lights out,
stretches and gaps, both clock changes, beginning, resuming and closing nights, what happens on opening, garbage in
storage, the history, a night's pages and stepping back through the nights, the back-in-bed reminder, the
night line's picture, the tag window and how presses are read.
`tools/screen.test.ts` checks the screen against a stand-in bar: one request swaps the screen, the front first in a
large frame, a refused clear, and a bar that refuses while a timer runs.
`tools/interface.test.ts` checks the shared interface rules: the tips, the wheel going round the pages, the help lines' format
and width (day and night), the tips' words against their room, each tip's button picture (in the shared places, at
night no brighter than the words), when the night's faint hint and its reminder show, the words after a press, the
reasons, the colours' key, and every control's name in blue (dimmed at night) with its line's parts end to end.

## Art and sound

Every picture is drawn in code: `tools/make_art.py` draws the animated icons and the night's ripple pixel by pixel
(the pictures of buttons in the shapes and colours of the bar's own Start/Pause plate and OK wheel, the same as on
every tip card of the set) and packs them with the
firmware's own encoder, and draws the two app icons (the moon over the night line, to BUSY's rules for menu icons);
`tools/make_sounds.py` computes the three soft sounds. `tools/sample_nights.py` writes two weeks of made-up
nights for trying the morning pages, `tools/text_width.py` measures text against the display's room, and
`tools/readme_picture.py` builds the picture at the top of this README from the catalog screenshots, in their order.

```sh
python3 -m pip install Pillow
git clone --depth 1 https://github.com/busy-app/busybar-firmware ../busybar-firmware   # its encoder, scripts/seq2anim.py
python3 tools/make_art.py          # or BUSY_FIRMWARE_SCRIPTS=<path to busybar-firmware/scripts> python3 tools/make_art.py
python3 tools/make_sounds.py       # plain Python, nothing to install
```

The art and sounds are already in `src/`; these commands only make them again.

Letter widths are measured from the BUSY Bar's built-in fonts (SIL Open Font License 1.1, based on Ark Pixel Font, © 2021 TakWolf, © 2024-2026 Flipper FZCO).

## Building

The project was made with BUSY Bar Emulator; see AGENTS.md. `busy-emulator dev --once` builds, installs and
starts it; `busy-emulator typecheck` checks the types.

## Support

Questions, bugs and ideas are welcome: open an issue in this repository on GitHub.

## Licence

MIT.
