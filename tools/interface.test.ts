// The shared interface rules (Nov 29), checked outside the BUSY Bar:   node --test tools/interface.test.ts
// The tips move on one card per control and end only after the last card or Back; a turn past the first or last page
// is told apart, for its nudge; the back display's help lines keep one format and fit; the tips' words fit their room,
// beside a picture of the button they teach, at night no brighter than the words; the night's faint hint and help
// lines show while the night waits, and not with "Nothing"; every control's name on the front display is in button
// blue (dimmed at night to its words), its parts end to end and within the display.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { CARD_MS, TURN_GUARD_MS, createHints } from "../src/hints.ts";
import { HELP_DAY, HELP_EMPTY, HELP_HOLDS, HELP_HOLDS_BACK, HELP_PAUSED, HELP_PICK, cyclePage, cyclePageMs, dayModel } from "../src/pages.ts";
import type { Config } from "../src/config.ts";
import settings from "../src/appmeta/settings.json" with { type: "json" };
import { BUTTON_BLUE, DAY_BUTTONS, buttonPicture, controlParts, plain } from "../src/buttons.ts";
import { DEFAULT_REASONS, MAX_REASONS } from "../src/tagwindow.ts";
import type { Element } from "../src/screen.ts";
import { BACK_TEXT_ROOM, NIGHT_HELP, NIGHT_HELP_TAGGING, nightBack } from "../src/back.ts";
import { GOLD, NIGHT_BLUE, NIGHT_BLUE_SOFT, NIGHT_BUTTONS, NIGHT_WORDS, TAG_COLORS, nightCardFront } from "../src/draw.ts";
import { HINT_CARDS, HOLD_TIP, LOOK_TIP, PAUSE_TIP, TIP_ROOM, nightTipFront, pickTip, tipFront } from "../src/tips.ts";
import { KEY_PAGE, NIGHT_HINT, NIGHT_REMIND, clockFits, nightFront, pageFront, pageReadMs, textPage, type NightView } from "../src/views.ts";
import { normalAdvance, smallAdvance, smallWidth } from "../src/widths.ts";

const CONFIG: Config = { bedtime: 22 * 60 + 30, wake: 6 * 60 + 30, show: "line", dim: true, tags: ["Child", "Me", "Other"], sound: false, hour24: false, tips: "once" };

/** Tips with a clock the test moves by hand, and a count of how often they ended. */
function tips() {
  let clock = 1_000_000;
  let ended = 0;
  const hints = createHints(
    () => {},
    () => {
      ended += 1;
    },
    () => clock,
  );
  return {
    hints,
    later(ms: number) {
      clock += ms;
    },
    get ended() {
      return ended;
    },
    get at() {
      return hints.card === null ? -1 : HINT_CARDS.indexOf(hints.card);
    },
  };
}

test("tips: each press moves on one card and the last one ends them, once", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const t = tips();
    t.hints.start();
    assert.equal(t.at, 0);
    for (let i = 1; i < HINT_CARDS.length; i += 1) {
      t.hints.step(false);
      assert.equal(t.at, i);
    }
    assert.equal(t.ended, 0, "not seen until the last card has gone");
    t.hints.step(false);
    assert.equal(t.at, -1);
    assert.equal(t.ended, 1);
    t.hints.step(false);
    t.hints.end();
    assert.equal(t.ended, 1, "ending again does nothing");
  } finally {
    mock.timers.reset();
  }
});

test("tips: a turn counts once in 0.6 s, and the cards still move on by themselves", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const t = tips();
    t.hints.start();
    t.hints.step(true);
    assert.equal(t.at, 0, "the rest of the turn that showed the card");
    t.later(TURN_GUARD_MS);
    t.hints.step(true);
    assert.equal(t.at, 1);
    t.hints.step(true);
    assert.equal(t.at, 1, "one turn, several steps: one card");
    t.later(CARD_MS);
    mock.timers.tick(CARD_MS);
    assert.equal(t.at, 2, "the timer moves the cards on");
  } finally {
    mock.timers.reset();
  }
});

test("tips: Back puts them away at once, counted as seen; a stop leaves them unseen", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const t = tips();
    t.hints.start();
    t.hints.step(false);
    t.hints.end();
    assert.equal(t.at, -1);
    assert.equal(t.ended, 1);
    mock.timers.tick(CARD_MS * 10);
    assert.equal(t.at, -1, "no card comes back after Back");

    const closed = tips();
    closed.hints.start();
    closed.hints.stop();
    mock.timers.tick(CARD_MS * 10);
    assert.equal(closed.ended, 0, "an app closed halfway shows the tips again next time");
  } finally {
    mock.timers.reset();
  }
});

test("the wheel over a night's pages: one page a turn, round past either end", () => {
  assert.deepEqual(cyclePage(2, 1, 5), { index: 3, wrapped: false });
  assert.deepEqual(cyclePage(2, -1, 5), { index: 1, wrapped: false });
  assert.deepEqual(cyclePage(4, 1, 5), { index: 0, wrapped: true }, "past the last: the first");
  assert.deepEqual(cyclePage(0, -1, 5), { index: 4, wrapped: true }, "back past the first: the last");
  assert.deepEqual(cyclePage(3, 3, 5), { index: 1, wrapped: true }, "a quick turn carries on round");
  assert.deepEqual(cyclePage(0, 1, 1), { index: 0, wrapped: true }, "one page stays");
});

const PAIR = "[A-Z]+( [A-Z]+)*: [A-Z]+( [A-Z]+)*";
const FORMAT = new RegExp(`^${PAIR}(   ${PAIR})*$`);

test("help lines: CONTROL: ACTION pairs three spaces apart, Back always named, within the back display", () => {
  const format = FORMAT;
  for (const line of [HELP_DAY, HELP_PAUSED, HELP_HOLDS, HELP_HOLDS_BACK, HELP_EMPTY, ...HELP_PICK]) {
    assert.match(line, format, line);
    assert.ok(smallWidth(line) <= BACK_TEXT_ROOM, `${line}: ${smallWidth(line)} of ${BACK_TEXT_ROOM} px`);
  }
  for (const line of [HELP_HOLDS, HELP_HOLDS_BACK, HELP_EMPTY, HELP_PICK[1]]) assert.ok(line.includes("BACK: "), line);
  assert.ok(HELP_PICK[0].startsWith("TURN: ") && HELP_PICK[0].includes("START: OPEN"), "the picker: the wheel, then Start/Pause");
  assert.ok(HELP_DAY.startsWith("START: PAUSE") && HELP_PAUSED.startsWith("START: GO ON"), "Start/Pause first");

  const empty = dayModel([], CONFIG, 1_800_000_000, 480);
  assert.deepEqual(empty.backFor(0, false).help, ["", HELP_EMPTY], "before the first night: the hold and Back");
});

const TIPS = [...HINT_CARDS, HOLD_TIP, PAUSE_TIP, LOOK_TIP];

test("the tips' words fit beside their picture, standing still, in the small font", () => {
  assert.equal(TIP_ROOM, 56, "from x 15 to x 70, the right margin kept");
  for (const tip of TIPS) {
    for (const line of [tip.title, tip.text]) assert.ok(smallWidth(plain(line)) <= TIP_ROOM, `${line}: ${smallWidth(plain(line))} px`);
    for (const front of [tipFront(tip), nightTipFront(tip)]) {
      for (const e of front) if (e.type === "text") assert.equal((e as { font?: string }).font, "small", `${tip.title}: ${e.id}`);
    }
  }
  assert.ok(HINT_CARDS.some((card) => /OK/.test(card.text) && /undo/i.test(card.text)), "the undo tip names OK");
});

/** Light given off by a #RRGGBB colour (relative luminance). */
function luminance(hex: string): number {
  const channel = (i: number): number => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** An XPM picture's size and colours. */
function xpm(e: Element): { width: number; height: number; colors: string[] } {
  const lines = (e as { data: string }).data.split("\n");
  const [width, height] = lines[1].split(" ").map(Number);
  return { width, height, colors: lines.filter((line) => / c #/.test(line)).map((line) => line.slice(-7)) };
}

test("each tip pictures its button: by day moving, at night still and no brighter than the words", () => {
  const expected = new Map([
    ["Press Start", "start"],
    ["Turn after", "turn"],
    ["Hold OK", "hold"],
    ["Hold Start", "holdStart"],
    ["Paused", "start"],
  ]);
  for (const tip of TIPS) {
    const day = tipFront(tip);
    const night = nightTipFront(tip);
    /** Where each line's first word starts. */
    const words = (front: Element[]): number[] => front.filter((e) => e.type === "text" && !e.id.includes("_")).map((e) => e.x ?? 0);
    if (tip.button === null) {
      assert.ok(["Line: your night", "Leave open"].includes(tip.title), "only the cards that teach no control have no button");
      assert.ok(!namesAny(tip), `${tip.title}: names no control`);
      assert.ok(!night.some((e) => e.type === "xpmbitmap"), "and at night no picture: its words keep their own place");
      continue;
    }
    assert.equal(tip.button, expected.get(plain(tip.title)), tip.title);
    const animation = day.find((e) => e.type === "animation") as { path: string; x: number; y: number };
    assert.deepEqual([animation.x, animation.y], [1, 1], `${tip.title}: the 12x14 corner`);
    assert.match(animation.path, /^animations\/(press|wheel|holdok|hold)\.anim$/);
    assert.deepEqual(words(day), [15, 15]);
    const picture = night.find((e) => e.type === "xpmbitmap");
    assert.ok(picture !== undefined, `${tip.title}: a picture at night`);
    assert.deepEqual(words(night), [15, 15]);
    const { width, height, colors } = xpm(picture);
    const wheel = tip.button === "turn" || tip.button === "hold";
    assert.deepEqual([picture.x, picture.y], wheel ? [1, 2] : [1, 5], `${tip.title}: the shared place`);
    assert.ok((picture.x ?? 0) + width <= 13 && (picture.y ?? 0) + height <= 16, `${tip.title}: inside the corner`);
    for (const color of colors) assert.ok(luminance(color) <= luminance(NIGHT_WORDS), `${tip.title}: ${color} is brighter than the words`);
  }
  // The night's held amber is still amber: more green than the reds, so a hold reads apart from a press.
  assert.ok(parseInt(NIGHT_BUTTONS.held.slice(3, 5), 16) > parseInt(NIGHT_BUTTONS.lit.slice(3, 5), 16));
  // By day the still pictures are the shared ones: grey, white where lit, amber when held.
  assert.deepEqual(DAY_BUTTONS, { body: "#B0B0B0", lit: "#FFFFFF", held: "#FFB020" });
  assert.deepEqual(xpm(buttonPicture("holdStart")).colors, ["#FFB020"]);
  assert.deepEqual(xpm(buttonPicture("hold")).colors, ["#B0B0B0", "#FFB020"]);
});

/** A night view at rest: the line only, nothing said, nothing held. */
function resting(change: Partial<NightView> = {}): NightView {
  const start = 1_800_000_000;
  return {
    show: "line",
    line: { start, end: start + 8 * 3600, now: start + 3600, wakes: [], hours: [], best: null, reveal: 0 },
    clock: "11:40p",
    top: null,
    bottom: null,
    hint: NIGHT_HINT,
    hold: null,
    ripple: null,
    card: null,
    tagging: false,
    ...change,
  };
}

const ids = (elements: readonly { id: string }[]): string[] => elements.map((e) => e.id);

test("the night's help lines: presses and the turn, the holds, then Back, each within the back display", () => {
  for (const lines of [NIGHT_HELP, NIGHT_HELP_TAGGING]) {
    assert.equal(lines.length, 3);
    for (const line of lines) {
      assert.match(line, FORMAT, line);
      assert.ok(smallWidth(line) <= BACK_TEXT_ROOM, `${line}: ${smallWidth(line)} of ${BACK_TEXT_ROOM} px`);
    }
    assert.ok(lines[2].endsWith("BACK: LEAVE"));
  }
  assert.ok(NIGHT_HELP[0].startsWith("START: "));
  assert.ok(NIGHT_HELP[1].startsWith("HOLD START: ") && NIGHT_HELP[2].startsWith("HOLD OK: "));
});

test("the night's faint hint: while the night waits, beside the clock, and never with Nothing", () => {
  assert.ok(clockFits("12:59p", NIGHT_HINT), "the hint and the widest clock share the top row");
  assert.ok(ids(nightFront(resting())).includes("nhint"));
  assert.deepEqual(ids(nightFront(resting({ show: "clock" }))).filter((id) => id === "nclock" || id === "nhint"), ["nclock", "nhint"]);
  assert.ok(!ids(nightFront(resting({ top: { left: "3:12", right: "1 so far" } }))).includes("nhint"), "words after a press take the row");
  assert.ok(!ids(nightFront(resting({ show: "dark" }))).includes("nhint"));
  assert.ok(!ids(nightFront(resting({ card: { title: "Back again:", text: "stop logging" } }))).includes("nhint"));

  const back = nightBack(resting());
  assert.deepEqual(ids(back), ["mline", "mhelp0", "mhelp1", "mhelp2"]);
  assert.equal(nightBack(resting({ show: "dark" })).length, 0, "Nothing keeps the back display dark too");
  const tagging = nightBack(resting({ tagging: true, top: { left: "3:12", right: "Child" } }));
  assert.equal((tagging[1] as { text?: string }).text, NIGHT_HELP_TAGGING[0]);
});

// ------------------------------------------------------------------ after the test run (Nov 29): logged, reminded, explained

test("after a press: logged, then what woke you in place of the line; after it, the hint says how to say back in bed", () => {
  const rippling = nightFront(resting({ top: { left: "Logged 3:12", right: "" }, ripple: { x: 30, turn: 1 } }));
  assert.ok(ids(rippling).includes("lline") && ids(rippling).includes("rip1"), "first the line ripples at the new tick");
  const asking = nightFront(resting({ top: { left: "Logged 3:12", right: "" }, bottom: { left: "{Turn}: what woke you", right: "", strong: false } }));
  assert.ok(!ids(asking).includes("lline"), "then the words take the line's place");
  assert.deepEqual(textsOf(asking), ["Logged 3:12", "Turn", ": what woke you"]);
  assert.ok(!ids(asking).includes("nhint"), "words after a press take the top row");
  for (const left of ["{Turn}: what woke you", ...DEFAULT_REASONS, "Undo?"]) {
    const right = left.startsWith("{") ? "" : left === "Undo?" ? "Press {OK}" : "{OK}: done";
    const both = smallWidth(plain(left)) + (right === "" ? 0 : 4 + smallWidth(plain(right)));
    assert.ok(both <= 70, `${left} ${right}: ${both} px`);
  }
  assert.ok(smallWidth("Logged 12:59p") <= 70);

  const remind = nightFront(resting({ hint: NIGHT_REMIND }));
  assert.deepEqual(textsOf(remind), ["Hold OK", ": in bed"]);
  const lateClock = nightFront(resting({ show: "clock", clock: "12:59p", hint: NIGHT_REMIND }));
  assert.ok(!ids(lateClock).includes("nclock"), "a clock too wide to share the row gives way to the reminder");
  const clock = nightFront(resting({ show: "clock", clock: "2:14", hint: NIGHT_REMIND }));
  assert.ok(ids(clock).includes("nclock"), "a narrow clock stays beside it");
  assert.ok(!ids(nightFront(resting({ show: "dark", hint: NIGHT_REMIND }))).includes("nhint"), "Nothing stays dark");
});

test("what woke you: reasons by default, Pets among them, each fits the setting and has its own colour", () => {
  assert.deepEqual(DEFAULT_REASONS, ["Child", "Pets", "Bathroom", "Noise", "Other"]);
  assert.equal(DEFAULT_REASONS.length, MAX_REASONS);
  for (const reason of DEFAULT_REASONS) assert.ok(reason.length <= 8, reason);
  const field = (settings as { fields: Record<string, { label: string; description?: string; max_length?: number }> }).fields.tags;
  assert.equal(field.label, "What woke you");
  assert.ok(field.description?.includes(DEFAULT_REASONS.join(", ")), "the setting names the defaults");
  assert.ok(field.description?.includes(`Up to ${MAX_REASONS} reasons`), "and how many");
  assert.ok((field.max_length ?? 0) >= MAX_REASONS * 8 + (MAX_REASONS - 1) * 2, "five reasons of 8 letters fit the field");
  assert.equal((settings as { version: number }).version, 5, "the field changed: its version too");
  // Untagged first, then one colour for each reason, all different, none the longest stretch's gold.
  assert.equal(TAG_COLORS.length, MAX_REASONS + 1);
  assert.equal(new Set(TAG_COLORS).size, TAG_COLORS.length);
  assert.ok(!TAG_COLORS.includes(GOLD));
});

test("the colours explain themselves: a tip by the line, and the morning's key in the colours it names", () => {
  const line = HINT_CARDS.find((tip) => tip.icon === "line");
  assert.ok(line !== undefined && /line/i.test(line.title) && /tick/i.test(line.text));
  const key = pageFront(KEY_PAGE);
  assert.deepEqual(
    key.map((e) => [(e as { text: string }).text, (e as { color: string }).color]),
    [
      ["Ticks", "#FFB020FF"],
      [": wake-ups", "#FFFFFFB0"],
      ["Gold", "#FFD060FF"],
      [": longest stretch", "#FFFFFFB0"],
    ],
  );
  assertEndToEnd(key, 70);
});

/** Whether a tip names a control anywhere. */
function namesAny(tip: { title: string; text: string }): boolean {
  return [tip.title, tip.text].some((line) => controlParts(line).some((part) => part.control));
}

const textsOf = (elements: readonly Element[]): string[] => elements.filter((e) => e.type === "text").map((e) => (e as { text: string }).text);

/** The text elements of each line follow on from each other with no gap or overlap, and end within the display. */
function assertEndToEnd(elements: readonly Element[], right: number): void {
  const lines = new Map<string, Element[]>();
  for (const e of elements) {
    if (e.type !== "text") continue;
    const line = e.id.split("_")[0];
    lines.set(line, [...(lines.get(line) ?? []), e]);
  }
  for (const [line, parts] of lines) {
    for (let i = 1; i < parts.length; i += 1) {
      const before = parts[i - 1] as { text: string; x: number };
      const after = parts[i] as { text: string; x: number };
      // The next part starts where the one before ends, a space left as room where the words had one.
      const gap = after.x - before.x - smallAdvance(before.text);
      assert.ok(gap === 0 || gap === smallAdvance(" "), `${line}: "${before.text}" then "${after.text}" ${gap} px apart`);
    }
    const last = parts[parts.length - 1] as { text: string; x: number; align: string };
    const end = last.align.endsWith("right") ? last.x : last.x + smallWidth(last.text) - 1;
    const first = parts[0] as { text: string; x: number; align: string };
    const start = first.align.endsWith("right") ? first.x - smallWidth(first.text) + 1 : first.x;
    assert.ok(start >= 1 && end <= right, `${line} runs from ${start} to ${end}`);
  }
}

/** Light given off by a #RRGGBB(AA) colour (relative luminance). */
const light = (color: string): number => luminance(color.slice(0, 7));

test("button words: every control's name on the front is button blue, the rest in its line's colour", () => {
  const day: Element[][] = [...TIPS.map(tipFront), pageFront(textPage("moon", "No nights yet", "{Hold Start}: night"))];
  const night: Element[][] = [
    ...TIPS.map(nightTipFront),
    nightFront(resting()),
    nightFront(resting({ hint: NIGHT_REMIND })),
    nightFront(resting({ top: { left: "{Hold Start}:", right: "morning" } })),
    nightFront(resting({ top: { left: "Logged 3:12", right: "" }, bottom: { left: "Undo?", right: "Press {OK}", strong: true } })),
    nightFront(resting({ top: { left: "Logged 3:12", right: "" }, bottom: { left: "Bathroom", right: "{OK}: done", strong: true } })),
    nightCardFront("Goodnight", "{Start}: log a wake"),
    nightCardFront("{Back} again:", "stop logging"),
    nightCardFront("Not logged", "{Hold Start} longer"),
    nightCardFront("Not logged", "{Hold OK} longer"),
    nightCardFront("Log full: 40 a night", "{Hold Start}: morning"),
  ];
  const controls = new Set(["Start", "OK", "Back", "Turn", "Hold Start", "Hold OK"]);
  const blues = new Set([BUTTON_BLUE, NIGHT_BLUE, NIGHT_BLUE_SOFT]);
  for (const [frames, isNight] of [
    [day, false],
    [night, true],
  ] as const) {
    for (const frame of frames) {
      assertEndToEnd(frame, 70);
      for (const e of frame) {
        if (e.type !== "text") continue;
        const { text, color } = e as { text: string; color: string };
        // Every control's name is blue, and only those words are.
        assert.equal(controls.has(text), blues.has(color), `"${text}" in ${color}`);
        if (blues.has(color)) assert.equal(color === BUTTON_BLUE, !isNight, `"${text}": full blue by day, dimmed at night`);
      }
    }
  }
  // At night the blue gives off no more light than the words of its line, and not much less; it stays blue.
  assert.ok(light(NIGHT_BLUE) <= light(NIGHT_WORDS) && light(NIGHT_BLUE) > 0.9 * light(NIGHT_WORDS));
  assert.ok(light(NIGHT_BLUE_SOFT) <= light("#581404") && light(NIGHT_BLUE_SOFT) > 0.9 * light("#581404"));
  for (const blue of [NIGHT_BLUE, NIGHT_BLUE_SOFT]) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(blue.slice(i, i + 2), 16));
    assert.ok(b > g && g > r, `${blue} is still a light blue`);
  }
  // "Back in bed" is an action, not the Back button.
  assert.ok(!textsOf(nightTipFront(HINT_CARDS[2])).includes("Back"));
});

test("words aligned right stay at the right: never in the scrolling box, which keeps its words at its left", () => {
  const look = nightFront(resting({ top: { left: "2:41", right: "2 so far" } }));
  const right = look.find((e) => e.id === "nright") as { align: string; x: number; width?: number };
  assert.deepEqual([right.align, right.x, right.width], ["top_right", 70, undefined]);
  const second = nightFront(resting({ top: { left: "{Hold Start}:", right: "morning" } }));
  assert.equal((second.find((e) => e.id === "nright") as { width?: number }).width, undefined);
});

test("the morning's pages that scroll stay up until their end has been read", () => {
  assert.equal(pageReadMs(textPage(null, "Woke at", "1:12 3:40")), 0, "a page that fits needs no more than the usual time");
  const long = pageReadMs(textPage("zz", "Longest stretch", "4h 30m  (2:10 to 6:40)"));
  // It runs 110 px in a room of 56: 54 px at 15 px a second after the 1.2 s wait, then 1.5 s to read the end.
  assert.equal(long, 1200 + (54 * 60000) / 900 + 1500);
  assert.equal(pageReadMs(KEY_PAGE), 0);
  // Each page's label stands still beside the widest date, the date dim at the top right; the hero's date always fits
  // beside a count of one digit, and gives way to a wide one beside two digits.
  const dates = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].flatMap((day) => Array.from({ length: 31 }, (_, i) => `${day} ${i + 1}`));
  const widest = dates.reduce((a, b) => (smallWidth(a) >= smallWidth(b) ? a : b));
  for (const [icon, label] of [["zz", "Longest"], ["eye", "Awake"], ["gap", "Unlogged"], [null, "Woke at"], [null, "In bed"], [null, "In bed from"], [null, "Got up"]] as const) {
    const front = pageFront({ ...(textPage(icon, label, "1:12") as Extract<ReturnType<typeof textPage>, { kind: "text" }>), date: widest });
    const date = front.find((e) => e.id === "pdate") as { x: number; align: string; color: string };
    assert.deepEqual([date.x, date.align, date.color], [70, "top_right", "#FFFFFF60"]);
    const x = icon === null ? 1 : 15;
    assert.ok(x + smallWidth(label) + 3 + smallWidth(widest) <= 71, `${label} beside ${widest}`);
  }
  assert.ok(15 + smallWidth("Woke by") + 3 + smallWidth(widest) <= 71, "Woke by beside the date");
  const hero = (count: number) => pageFront({ kind: "hero", count, label: widest, line: { start: 0, end: 3600, now: 0, wakes: [], hours: [], best: null, reveal: 0 } });
  for (let count = 0; count <= 9; count += 1) assert.ok(hero(count).some((e) => e.id === "hwhen"), `${count} with ${widest}`);
  assert.ok(!hero(40).some((e) => e.id === "hwhen"), "40 and the widest date: no room");
  for (const title of ["Pick night", "Hold on"]) assert.ok(normalAdvance(title) - 1 <= TIP_ROOM, `the hold's title ${title} stands still`);
  // The picker: every date of the year and every count stand still beside the turning wheel.
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const widestDate = days.flatMap((d) => months.flatMap((m) => Array.from({ length: 31 }, (_, i) => `${d} ${m} ${i + 1}`))).reduce((a, b) => (smallWidth(a) >= smallWidth(b) ? a : b));
  assert.ok(smallWidth(widestDate) <= TIP_ROOM, `${widestDate}: ${smallWidth(widestDate)} px`);
  assert.ok(smallWidth("40 wake-ups") <= TIP_ROOM && smallWidth("No wake-ups") <= TIP_ROOM);
  // The report's title on the back display, the widest date and count, leaves room for "Last night" at the right.
  const title = `${widestDate}: 40 wake-ups`;
  assert.ok(smallWidth(title) + 4 + smallWidth("Last night") <= BACK_TEXT_ROOM, `${title}: ${smallWidth(title)} px`);
  const picker = tipFront(pickTip("Wed Nov 25", "3 wake-ups"));
  assert.equal((picker[0] as { path?: string }).path, "animations/wheel.anim", "the wheel turning in the corner");
  assert.deepEqual(picker.slice(1).map((e) => (e as { text?: string }).text), ["Wed Nov 25", "3 wake-ups"]);
  assert.equal(cyclePageMs(0), 4000);
  assert.equal(cyclePageMs(long), long);
  const many = pageReadMs(textPage(null, "Woke at", Array.from({ length: 30 }, () => "12:59p").join(" ")));
  assert.equal(cyclePageMs(many), 12000, "a night of many wake-ups: the wheel shows the rest");
});
