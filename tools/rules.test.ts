// The app's rules, checked outside the BUSY Bar with Node's own test runner (nothing to install):
//   sh tools/test.sh        or        node --test tools/rules.test.ts
// Node 22.18 or newer runs the .ts files as they are. Every time below is built from a wall-clock time and a time
// zone offset, as the bar gives them (480 is UTC-8, 420 is UTC-7).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Config } from "../src/config.ts";
import { duration, eveningOf, hourLabel, minutesShort, timeShort } from "../src/clock.ts";
import {
  BACK_WITHIN_S,
  MAX_WAKES,
  REMIND_S,
  awaitingBed,
  backInBed,
  beginNight,
  closePastNoon,
  history,
  inWindow,
  isMorning,
  liveSpan,
  logWake,
  longest,
  newNight,
  noonOf,
  offsetAt,
  sayGoodMorning,
  stretches,
  tidyNights,
  touchLightsOut,
  type Night,
} from "../src/nights.ts";
import { KEEP, nightFrom, nightRow } from "../src/store.ts";
import { HELP_DAY, HELP_HOLDS, HELP_HOLDS_BACK, HELP_PAUSED, HELP_PICK, countText, dayModel, wrapParts } from "../src/pages.ts";
import { REPORT_LABEL_ROOM, REPORT_ROOM, REPORT_ROWS } from "../src/back.ts";
import { normalAdvance, smallWidth } from "../src/widths.ts";

const PST = 480;
const PDT = 420;
const CONFIG: Config = { bedtime: 22 * 60 + 30, wake: 6 * 60 + 30, show: "line", dim: true, tags: ["Child", "Me", "Other"], sound: false, hour24: false, tips: "once" };

/** Seconds since 1970 of a wall-clock time with an offset. */
function at(y: number, mo: number, d: number, h: number, mi: number, offset = PST): number {
  return Date.UTC(y, mo - 1, d, h, mi) / 1000 + offset * 60;
}

/** The evening a date belongs to: local days since 1970. */
function evening(y: number, mo: number, d: number): number {
  return Date.UTC(y, mo - 1, d) / 86400000;
}

/** A night of Nov 25, 2026: lights out 22:41, wake-ups at 1:12 (back 1:31), 3:40 and 5:05, up at 6:55. */
function sampleNight(): Night {
  const night = newNight(evening(2026, 11, 25), at(2026, 11, 25, 22, 30), PST, false);
  night.lightsOut = at(2026, 11, 25, 22, 41);
  night.wakes.push({ at: at(2026, 11, 26, 1, 12), offset: PST, tag: 1, back: at(2026, 11, 26, 1, 31) });
  night.wakes.push({ at: at(2026, 11, 26, 3, 40), offset: PST, tag: 1, back: 0 });
  night.wakes.push({ at: at(2026, 11, 26, 5, 5), offset: PST, tag: 2, back: 0 });
  sayGoodMorning(night, at(2026, 11, 26, 6, 55), PST);
  return night;
}

test("a moment belongs to the evening it follows, until noon", () => {
  assert.equal(eveningOf(at(2026, 11, 25, 23, 30), PST), evening(2026, 11, 25));
  assert.equal(eveningOf(at(2026, 11, 26, 1, 0), PST), evening(2026, 11, 25));
  assert.equal(eveningOf(at(2026, 11, 26, 11, 59), PST), evening(2026, 11, 25));
  assert.equal(eveningOf(at(2026, 11, 26, 12, 0), PST), evening(2026, 11, 26));
});

test("times are written as the clock showed them", () => {
  assert.equal(timeShort(at(2026, 11, 26, 3, 40), PST, false), "3:40");
  assert.equal(timeShort(at(2026, 11, 25, 23, 40), PST, false), "11:40p");
  assert.equal(timeShort(at(2026, 11, 26, 0, 52), PST, false), "12:52");
  assert.equal(timeShort(at(2026, 11, 25, 23, 40), PST, true), "23:40");
  assert.equal(hourLabel(22, false), "10p");
  assert.equal(hourLabel(0, false), "12a");
  assert.equal(duration(2 * 3600 + 31 * 60), "2h 31m");
  assert.equal(duration(20), "under 1 min");
  assert.equal(minutesShort(20), "1 min");
});

test("a second press within two minutes is the same wake-up", () => {
  const night = newNight(evening(2026, 11, 25), at(2026, 11, 25, 22, 30), PST, true);
  const first = logWake(night, at(2026, 11, 26, 2, 0), PST);
  assert.equal(first.kind, "new");
  assert.equal(logWake(night, at(2026, 11, 26, 2, 1), PST).kind, "same");
  assert.equal(logWake(night, at(2026, 11, 26, 2, 3), PST).kind, "new");
  assert.equal(night.wakes.length, 2);
});

test("the log stops at its most wake-ups", () => {
  const night = newNight(evening(2026, 11, 25), at(2026, 11, 25, 22, 30), PST, true);
  for (let i = 0; i < MAX_WAKES; i += 1) logWake(night, at(2026, 11, 25, 23, 0) + i * 600, PST);
  assert.equal(logWake(night, at(2026, 11, 26, 11, 0), PST).kind, "full");
});

test("back in bed closes only a recent, open wake-up", () => {
  const night = newNight(evening(2026, 11, 25), at(2026, 11, 25, 22, 30), PST, true);
  assert.equal(backInBed(night, at(2026, 11, 26, 2, 0)).kind, "none");
  logWake(night, at(2026, 11, 26, 2, 0), PST);
  const closed = backInBed(night, at(2026, 11, 26, 2, 12));
  assert.equal(closed.kind, "closed");
  assert.equal(night.wakes[0].back, at(2026, 11, 26, 2, 12));
  assert.equal(backInBed(night, at(2026, 11, 26, 2, 20)).kind, "already");
  logWake(night, at(2026, 11, 26, 3, 0), PST);
  assert.equal(backInBed(night, at(2026, 11, 26, 3, 0) + BACK_WITHIN_S + 60).kind, "none");
});

test("stretches run between lights out, wake-ups (or back in bed) and good morning", () => {
  const night = sampleNight();
  assert.deepEqual(stretches(night), [
    [at(2026, 11, 25, 22, 41), at(2026, 11, 26, 1, 12)],
    [at(2026, 11, 26, 1, 31), at(2026, 11, 26, 3, 40)],
    [at(2026, 11, 26, 3, 40), at(2026, 11, 26, 5, 5)],
    [at(2026, 11, 26, 5, 5), at(2026, 11, 26, 6, 55)],
  ]);
  assert.deepEqual(longest(night), [at(2026, 11, 25, 22, 41), at(2026, 11, 26, 1, 12)]);
});

test("a stretch through time not logged does not count", () => {
  const night = sampleNight();
  night.gaps.push([at(2026, 11, 25, 23, 30), at(2026, 11, 26, 0, 10)]);
  assert.deepEqual(longest(night), [at(2026, 11, 26, 1, 31), at(2026, 11, 26, 3, 40)]);
});

test("clocks going back an hour: times as the clock showed them, durations as they were", () => {
  // Nov 1, 2026: at 2:00 PDT the clock goes back to 1:00 PST.
  const night = newNight(evening(2026, 10, 31), at(2026, 10, 31, 22, 30, PDT), PDT, true);
  logWake(night, at(2026, 11, 1, 1, 30, PDT), PDT);
  logWake(night, at(2026, 11, 1, 1, 20, PST), PST);
  const [first, second] = night.wakes;
  assert.equal(timeShort(first.at, first.offset, false), "1:30");
  assert.equal(timeShort(second.at, second.offset, false), "1:20");
  assert.equal(second.at - first.at, 50 * 60);
  sayGoodMorning(night, at(2026, 11, 1, 6, 40, PST), PST);
  assert.equal(offsetAt(night, at(2026, 11, 1, 6, 40, PST)), PST);
  assert.equal(offsetAt(night, at(2026, 11, 1, 1, 0, PDT)), PDT);
  // The line ends at 6:30 on the clock after the change, and the night closes at noon on that clock.
  assert.equal(liveSpan(night, CONFIG, PST)[1], at(2026, 11, 1, 6, 30, PST));
  assert.equal(noonOf(night.evening, PST), at(2026, 11, 1, 12, 0, PST));
});

test("clocks going forward an hour: an hour between 1:30 and 3:30", () => {
  // Mar 14, 2027: at 2:00 PST the clock goes forward to 3:00 PDT.
  const night = newNight(evening(2027, 3, 13), at(2027, 3, 13, 22, 30, PST), PST, true);
  logWake(night, at(2027, 3, 14, 1, 30, PST), PST);
  logWake(night, at(2027, 3, 14, 3, 30, PDT), PDT);
  const [first, second] = night.wakes;
  assert.equal(second.at - first.at, 3600);
  assert.equal(timeShort(second.at, second.offset, false), "3:30");
  assert.deepEqual(stretches(night).at(-1), [first.at, second.at]);
});

test("beginning a night: new, resumed with the time away, or taken up again after an early good morning", () => {
  const nights: Night[] = [];
  const begun = beginNight(nights, CONFIG, at(2026, 11, 25, 22, 0), PST, true);
  assert.equal(begun.resumed, false);
  assert.equal(begun.night.lightsOut, at(2026, 11, 25, 22, 0));
  logWake(begun.night, at(2026, 11, 26, 1, 0), PST);
  begun.night.alive = at(2026, 11, 26, 1, 0);
  const again = beginNight(nights, CONFIG, at(2026, 11, 26, 2, 0), PST, true);
  assert.equal(again.resumed, true);
  assert.equal(nights.length, 1);
  assert.deepEqual(again.night.gaps, [[at(2026, 11, 26, 1, 0), at(2026, 11, 26, 2, 0)]]);
  sayGoodMorning(again.night, at(2026, 11, 26, 5, 0), PST);
  beginNight(nights, CONFIG, at(2026, 11, 26, 5, 10), PST, true);
  assert.equal(again.night.closed, 0);
  assert.deepEqual(again.night.gaps.at(-1), [at(2026, 11, 26, 5, 0), at(2026, 11, 26, 5, 10)]);
});

test("lights out follows the controls only until two hours after bedtime, and never after a wake-up", () => {
  const night = newNight(evening(2026, 11, 25), at(2026, 11, 25, 21, 0), PST, true);
  assert.equal(touchLightsOut(night, CONFIG, at(2026, 11, 25, 23, 0)), true);
  assert.equal(touchLightsOut(night, CONFIG, at(2026, 11, 26, 3, 0)), false);
  assert.equal(night.lightsOut, at(2026, 11, 25, 23, 0));
  logWake(night, at(2026, 11, 25, 23, 30), PST);
  assert.equal(touchLightsOut(night, CONFIG, at(2026, 11, 25, 23, 45)), false);
});

test("when a night may begin, and when it is morning", () => {
  assert.equal(inWindow(at(2026, 11, 25, 20, 29), PST, CONFIG), false);
  assert.equal(inWindow(at(2026, 11, 25, 20, 30), PST, CONFIG), true);
  assert.equal(inWindow(at(2026, 11, 26, 8, 29), PST, CONFIG), true);
  assert.equal(inWindow(at(2026, 11, 26, 8, 30), PST, CONFIG), false);
  const night = newNight(evening(2026, 11, 25), at(2026, 11, 25, 22, 30), PST, true);
  assert.equal(isMorning(night, CONFIG, at(2026, 11, 26, 5, 29), PST), false);
  assert.equal(isMorning(night, CONFIG, at(2026, 11, 26, 5, 30), PST), true);
});

test("a night left open closes at noon, not logged since the app last ran", () => {
  const night = newNight(evening(2026, 11, 25), at(2026, 11, 25, 22, 30), PST, true);
  night.alive = at(2026, 11, 26, 3, 10);
  assert.equal(closePastNoon([night], at(2026, 11, 26, 11, 0), PST), false);
  assert.equal(closePastNoon([night], at(2026, 11, 26, 13, 0), PST), true);
  assert.equal(night.closed, at(2026, 11, 26, 12, 0));
  assert.deepEqual(night.gaps, [[at(2026, 11, 26, 3, 10), at(2026, 11, 26, 12, 0)]]);
});

test("saved nights are made sane: one per evening, none from the future", () => {
  const a = sampleNight();
  const b = newNight(a.evening, a.alive, PST, false);
  const future = newNight(evening(2027, 1, 1), at(2027, 1, 1, 22, 0), PST, false);
  const tidy = tidyNights([b, future, a], at(2026, 11, 26, 9, 0), PST);
  assert.deepEqual(tidy, [a]);
});

test("storage: a night survives the round trip, and garbage is refused or made sane", () => {
  const night = sampleNight();
  assert.deepEqual(nightFrom(JSON.parse(JSON.stringify(nightRow(night)))), night);
  assert.equal(nightFrom("nonsense"), null);
  assert.equal(nightFrom([0, 0, 0, 0, 0, 0, 0, [], []]), null);
  const odd = nightFrom([night.evening, 99999, "x", -5, null, 0, 0, [[1, 480, 9, 0], "bad", [0, 0, 0, 0]], [[5, 1], "x"]]);
  assert.ok(odd !== null);
  assert.equal(odd.offset, 0);
  assert.equal(odd.lightsOut, 0);
  assert.deepEqual(odd.wakes, [{ at: 1, offset: 480, tag: 0, back: 0 }]);
  assert.deepEqual(odd.gaps, []);
  // The fifth reason (Other, after Pets came in) is kept; a sixth does not exist.
  const fifth = nightFrom([night.evening, PST, PST, 0, 0, 0, 0, [[1, PST, 5, 0], [2, PST, 6, 0]], []]);
  assert.deepEqual(fifth?.wakes.map((wake) => wake.tag), [5, 0]);
});

test("history: the average, and the fewest and most (the newer on a tie)", () => {
  const nights = [3, 0, 5, 5].map((count, i) => {
    const night = newNight(evening(2026, 11, 20 + i), at(2026, 11, 20 + i, 22, 30), PST, true);
    for (let w = 0; w < count; w += 1) logWake(night, at(2026, 11, 21 + i, 1, 0) + w * 600, PST);
    sayGoodMorning(night, at(2026, 11, 21 + i, 6, 30), PST);
    return night;
  });
  const past = history(nights, evening(2026, 11, 24), 14);
  assert.equal(past.logged, 4);
  assert.equal(past.average, 13 / 4);
  assert.equal(past.fewest?.evening, evening(2026, 11, 21));
  assert.equal(past.most?.evening, evening(2026, 11, 23));
  assert.equal(past.evenings[0].night, null);
});

test("the day's pages: the count beside the line first, then the times and the rest", () => {
  const night = sampleNight();
  const model = dayModel([night], CONFIG, at(2026, 11, 26, 7, 0), PST);
  const [hero, times, best] = model.items.map((item) => item.page);
  assert.equal(hero.kind, "hero");
  assert.ok(hero.kind === "hero" && hero.count === 3 && hero.label === "Wed 25" && hero.line.best !== null, "its date, last night too");
  assert.ok(times.kind === "text" && times.label === "Woke at" && times.value === "1:12 3:40 5:05");
  assert.ok(best.kind === "text" && best.value === "2h 31m  (10:41p to 1:12)");
  const bed = model.items.find((item) => item.page.kind === "text" && item.page.label.startsWith("In bed"))?.page;
  assert.ok(bed?.kind === "text" && bed.label === "In bed" && bed.value === "10:41p - 6:55", "when you went to bed and got up");
  // Beside every page about the night, the back display holds its whole report.
  const back = model.backFor(0, false);
  assert.ok(back.kind === "report");
  assert.equal(back.title, "Wed Nov 25: 3 wake-ups");
  assert.equal(back.right, "Last night");
  assert.deepEqual(back.rows, [
    { label: "Woke at", value: "1:12  3:40  5:05" },
    { label: "Longest", value: "2h 31m  (10:41p to 1:12)" },
    { label: "In bed", value: "10:41p to 6:55  (8h 14m)" },
    { label: "Awake", value: "19 min  (1 of 3 timed)" },
    { label: "Woke by", value: "Child 2  Me 1" },
  ]);
  for (let i = 0; i < model.items.length; i += 1) assert.equal(model.backFor(i, false).kind, "report", "one night: no chart");
  const names = model.items.find((item) => item.page.kind === "names")?.page;
  assert.ok(names?.kind === "names" && names.label === "Woke by" && names.icon === "why" && names.date === "Wed 25");
  // Every page about the night carries its date; the colours' key and the two weeks do not.
  for (const { page } of model.items) {
    if (page.kind === "text" && page.icon !== "chart" && !page.small) assert.equal(page.date, "Wed 25", page.label);
    if (page.kind === "key" || (page.kind === "text" && (page.icon === "chart" || page.small))) assert.ok(!("date" in page && page.date), "no date on general pages");
  }
  assert.equal(countText(1), "1 wake-up");
});

test("the pages of a night: the newest with its key and two weeks; Hold OK picks a night by its date", () => {
  const nights = [0, 1, 2].map((i) => {
    const night = newNight(evening(2026, 11, 23 + i), at(2026, 11, 23 + i, 22, 40), PST, true);
    for (let w = 0; w <= i; w += 1) logWake(night, at(2026, 11, 24 + i, 2, 10 + w * 20), PST);
    sayGoodMorning(night, at(2026, 11, 24 + i, 6, 30), PST);
    return night;
  });
  const now = at(2026, 11, 26, 7, 0);
  const newest = dayModel(nights, CONFIG, now, PST);
  assert.equal(newest.nights, 3);
  assert.equal(newest.back, 0);
  assert.deepEqual(newest.choices, [
    { title: "Mon Nov 23", text: "1 wake-up" },
    { title: "Tue Nov 24", text: "2 wake-ups" },
    { title: "Wed Nov 25", text: "3 wake-ups" },
  ], "the nights to pick from, oldest first");
  // The two weeks' pages have their chart on the back display; every other page the night's report.
  newest.items.forEach((item, i) => assert.equal(newest.backFor(i, false).kind, item.chart === true ? "chart" : "report"));
  assert.ok(newest.items.some((item) => item.chart === true), "a chart beside the two weeks");
  const report = newest.backFor(0, false);
  assert.ok(report.kind === "report" && report.rows[report.rows.length - 1].value === "2.0 a night, last 3 nights", "the average in a row left over");
  // The picker's back display: the report of the night the wheel stands on, and how to pick.
  const picked = newest.pickBack(0);
  assert.ok(picked.kind === "report" && picked.title === "Mon Nov 23: 1 wake-up" && picked.right === "");
  assert.deepEqual(picked.help, HELP_PICK);
  assert.equal(newest.pickBack(9).title, "Wed Nov 25: 3 wake-ups", "kept within the nights");
  assert.ok(newest.items.every((item) => item.night === nights[2]), "all about the night just gone");
  assert.equal(newest.items[0].page.kind, "hero");
  assert.ok(newest.items.some((item) => item.page.kind === "key"), "the colours' key");
  assert.ok(newest.items.some((item) => item.page.kind === "text" && item.page.label.startsWith("Last 3 nights")), "the two weeks");
  assert.deepEqual(newest.backFor(0, false).help, [HELP_DAY, HELP_HOLDS]);
  assert.deepEqual(newest.backFor(0, true).help, [HELP_PAUSED, HELP_HOLDS], "paused: Start goes on");

  const before = dayModel(nights, CONFIG, now, PST, 1);
  assert.equal(before.back, 1);
  assert.deepEqual(before.choices, newest.choices, "the same nights to pick from");
  const hero = before.items[0].page;
  assert.ok(hero.kind === "hero" && hero.count === 2 && hero.label === "Tue 24", "its count, its day beside it");
  assert.ok(before.items.every((item) => item.night === nights[1]), "only that night's pages");
  assert.ok(!before.items.some((item) => item.page.kind === "key"), "the key and the two weeks stay with the newest");
  assert.equal(before.backFor(0, false).title, "Tue Nov 24: 2 wake-ups");
  assert.deepEqual(before.backFor(0, false).help, [HELP_DAY, HELP_HOLDS_BACK], "Back comes back to last night");
  assert.equal(dayModel(nights, CONFIG, now, PST, 9).back, 2, "no further back than the oldest saved");
  assert.deepEqual(dayModel([], CONFIG, now, PST, 1).choices, [], "nothing to pick before the first night");
  assert.equal(KEEP, 21, "three weeks saved, all of them to step back through");
  // Hold OK's card among the pages, when there is a night before to go to.
  for (const model of [newest, before]) assert.equal(model.items.filter((item) => item.page.kind === "tip").length, 1);
  assert.ok(!dayModel([nights[2]], CONFIG, now, PST).items.some((item) => item.page.kind === "tip"), "one night: no card");
});

test("a hold of OK waits for its end while a wake-up is open, so back in bed never shows what woke you first", async () => {
  const { bedOpen } = await import("../src/nights.ts");
  const night = newNight(evening(2026, 11, 25), at(2026, 11, 25, 22, 40), PST, true);
  assert.equal(bedOpen(night, at(2026, 11, 26, 1, 0)), false, "no wake-up: OK logs at once");
  const woke = at(2026, 11, 26, 2, 0);
  logWake(night, woke, PST);
  assert.equal(bedOpen(night, woke + 1), true);
  assert.equal(bedOpen(night, woke + BACK_WITHIN_S), true);
  assert.equal(bedOpen(night, woke + BACK_WITHIN_S + 1), false, "too long ago: OK logs at once");
  backInBed(night, woke + 600);
  assert.equal(bedOpen(night, woke + 700), false, "closed: OK logs at once");
});

test("back in bed: the faint hint reminds for half an hour after a wake-up, and nothing is guessed after it", () => {
  const night = newNight(evening(2026, 11, 25), at(2026, 11, 25, 22, 40), PST, true);
  assert.equal(awaitingBed(night, at(2026, 11, 26, 1, 0)), false, "no wake-up yet");
  const woke = at(2026, 11, 26, 2, 0);
  logWake(night, woke, PST);
  assert.equal(awaitingBed(night, woke + 60), true);
  assert.equal(awaitingBed(night, woke + REMIND_S - 1), true);
  assert.equal(awaitingBed(night, woke + REMIND_S), false, "after half an hour, taken as back in bed");
  assert.equal(night.wakes[0].back, 0, "no time awake is made up");
  backInBed(night, woke + 600);
  assert.equal(awaitingBed(night, woke + 660), false, "Hold OK ends the reminder");
  assert.equal(REMIND_S < BACK_WITHIN_S, true, "Hold OK still closes a wake-up after the reminder has gone");
});

test("in bed: both ends when known, or the one that is, in words", () => {
  const label = (night: Night): string[] =>
    dayModel([night], CONFIG, at(2026, 11, 26, 13, 0), PST)
      .items.map((item) => item.page)
      .flatMap((page) => (page.kind === "text" && /^(In bed|Got up)/.test(page.label) ? [`${page.label}: ${page.value}`] : []));
  assert.deepEqual(label(sampleNight()), ["In bed: 10:41p - 6:55"]);
  const noBed = sampleNight();
  noBed.lightsOut = 0;
  assert.deepEqual(label(noBed), ["Got up: 6:55"]);
  const noUp = sampleNight();
  noUp.up = 0;
  assert.deepEqual(label(noUp), ["In bed from: 10:41p"]);
  const neither = sampleNight();
  neither.lightsOut = 0;
  neither.up = 0;
  assert.deepEqual(label(neither), []);
  // Every pair of times from 8 p.m. to 2:59 a.m. and up to 11:59 a.m. stands still in the normal font (70 px, no icon).
  for (const hour24 of [false, true]) {
    for (const [h, m] of [[20, 0], [22, 0], [23, 59], [0, 0], [2, 59]]) {
      for (const [uh, um] of [[4, 0], [6, 55], [10, 0], [11, 59]]) {
        const value = `${timeShort(at(2026, 11, 25, h, m), PST, hour24)} - ${timeShort(at(2026, 11, 26, uh, um), PST, hour24)}`;
        assert.ok(normalAdvance(value) - 1 <= 70, `${value}: ${normalAdvance(value) - 1} px`);
      }
    }
  }
});

test("the day's pages before the first night", () => {
  const model = dayModel([], CONFIG, at(2026, 11, 26, 7, 0), PST);
  assert.equal(model.items.length, 1);
  assert.equal(model.backFor(0, false).kind, "empty");
});

test("text widths in the small font", () => {
  assert.equal(smallWidth("wake-ups"), 32);
  assert.equal(smallWidth(""), 0);
});

test("the bar's time stamps carry its offset", async () => {
  const { offsetFromStamp } = await import("../src/clock.ts");
  assert.equal(offsetFromStamp("2026-11-01T01:15:10-08:00"), PST);
  assert.equal(offsetFromStamp("2026-11-01T01:30:00-07:00"), PDT);
  assert.equal(offsetFromStamp("2026-10-02T14:30:45+05:30"), -330);
  assert.equal(offsetFromStamp("2026-10-02T14:30:45Z"), 0);
  assert.equal(offsetFromStamp("no zone"), null);
});

test("opening the app: a night goes on before wake time, ends after it, or begins in its window", async () => {
  const { onOpening, nightOpensAt } = await import("../src/nights.ts");
  const open = () => {
    const night = newNight(evening(2026, 11, 25), at(2026, 11, 25, 22, 30), PST, true);
    night.alive = at(2026, 11, 26, 3, 0);
    return night;
  };
  const before = [open()];
  assert.deepEqual(onOpening(before, CONFIG, at(2026, 11, 26, 5, 0), PST), { begin: true, changed: false });
  const after = [open()];
  assert.deepEqual(onOpening(after, CONFIG, at(2026, 11, 26, 7, 0), PST), { begin: false, changed: true });
  assert.equal(after[0].up, at(2026, 11, 26, 7, 0));
  assert.deepEqual(after[0].gaps, [[at(2026, 11, 26, 3, 0), at(2026, 11, 26, 7, 0)]]);
  assert.deepEqual(onOpening([], CONFIG, at(2026, 11, 25, 21, 0), PST), { begin: true, changed: false });
  assert.deepEqual(onOpening([], CONFIG, at(2026, 11, 25, 15, 0), PST), { begin: false, changed: false });
  assert.equal(nightOpensAt([], CONFIG, at(2026, 11, 25, 15, 0), PST), at(2026, 11, 25, 20, 30));
  assert.equal(nightOpensAt([], CONFIG, at(2026, 11, 25, 21, 0), PST), null);
});

test("the tag window: logged, what woke you in turn, then Undo, never needing an answer", async () => {
  const { openWindow, turnWindow, onUndo, windowWords, loggedWords } = await import("../src/tagwindow.ts");
  const wake = { at: at(2026, 11, 26, 3, 40), offset: PST, tag: 0, back: 0 };
  const window = openWindow(wake);
  assert.equal(loggedWords(wake, false), "Logged 3:40");
  assert.deepEqual(windowWords(window, CONFIG.tags), { left: "{Turn}: what woke you", right: "", strong: false });
  turnWindow(window, 1, 3);
  assert.equal(wake.tag, 1);
  assert.deepEqual(windowWords(window, CONFIG.tags), { left: "Child", right: "{OK}: done", strong: true });
  turnWindow(window, -1, 3);
  assert.equal(onUndo(window, 3), true);
  assert.equal(wake.tag, 0);
  assert.deepEqual(windowWords(window, CONFIG.tags), { left: "Undo?", right: "Press {OK}", strong: true });
  const fresh = openWindow({ ...wake });
  turnWindow(fresh, -1, 3);
  assert.equal(onUndo(fresh, 3), true);
});

test("presses: first contact, a short press, a hold to its end, and a press let go", async () => {
  const { createInput } = await import("../src/input.ts");
  const input = createInput(() => undefined);
  const ev = (key: "start" | "ok", action: "press" | "release" | "short" | "long" | "repeat") => input.decode({ key, action });
  assert.deepEqual(ev("start", "press"), { kind: "down", key: "start" });
  assert.deepEqual(ev("start", "short"), { kind: "short", key: "start" });
  assert.deepEqual(ev("start", "release"), { kind: "up", key: "start", held: false });
  ev("ok", "press");
  assert.deepEqual(ev("ok", "long"), { kind: "holding", key: "ok" });
  for (let i = 1; i < 8; i += 1) assert.equal(ev("ok", "repeat")?.kind, "holding");
  assert.deepEqual(ev("ok", "repeat"), { kind: "held", key: "ok" });
  assert.equal(ev("ok", "release"), null);
  ev("start", "press");
  ev("start", "long");
  assert.ok(input.hold !== null && input.hold.key === "start");
  assert.deepEqual(ev("start", "release"), { kind: "up", key: "start", held: true });
  ev("start", "press");
  input.finish();
  assert.equal(ev("start", "release"), null);
  assert.equal(input.decode({ key: "back", action: "short" })?.kind, "back");
  assert.deepEqual(input.decode({ key: "encoder", action: "clockwise", delta: 1 }), { kind: "turn", delta: 1 });
});

test("the night line as one picture: track, hour marks, ticks, the part gone and now, in a valid XPM", async () => {
  const { linePicture } = await import("../src/linepicture.ts");
  const palette = { track: "#111111FF", elapsed: "#222222FF", now: "#333333FF", tick: "#444444FF", awake: "#555555FF", best: "#666666FF", tags: null };
  const start = at(2026, 11, 25, 22, 0);
  const view = {
    start,
    end: start + 10 * 3600,
    now: start + 5 * 3600,
    wakes: [{ at: start + 2 * 3600, offset: PST, tag: 0, back: start + 3 * 3600 }],
    hours: [start + 3600],
    best: null,
    reveal: 0,
  };
  const picture = linePicture(view, 11, 2, palette);
  const lines = picture.data.split("\n");
  assert.equal(lines[0], "! XPM2");
  assert.equal(lines[1], "11 4 6 1");
  const rows = lines.slice(2 + 6);
  assert.equal(rows.length, 4);
  const colors = Object.fromEntries(lines.slice(3, 8).map((line) => [line.split(" ")[2], line[0]]));
  // Row 2 is the track: the part gone (to now, column 5) brighter, then the track; "now" over column 5.
  assert.equal(rows[2], colors["#222222"].repeat(5) + colors["#333333"] + colors["#111111"].repeat(5));
  // The tick stands two rows over column 2; its time awake runs to column 3 on the row above the track.
  assert.equal(rows[0][2], colors["#444444"]);
  assert.equal(rows[1].slice(2, 4), colors["#444444"] + colors["#555555"]);
  // The hour mark lies under the track.
  assert.equal(rows[3][1], colors["#111111"]);
});

test("the night's report on the back display: every row within its room, at most seven, the rest counted", () => {
  // A heavy night: many wake-ups, every reason, gaps, bed times at both ends.
  for (const hour24 of [false, true]) {
    const config: Config = { ...CONFIG, hour24, tags: ["Child", "Pets", "Bathroom", "Noise", "Other"] };
    for (const wakes of [1, 4, 9, 14, 40]) {
      const night = newNight(evening(2026, 11, 25), at(2026, 11, 25, 22, 30), PST, false);
      night.lightsOut = at(2026, 11, 25, 22, 41);
      for (let w = 0; w < wakes; w += 1) {
        const t = at(2026, 11, 25, 23, 0) + w * 600;
        night.wakes.push({ at: t, offset: PST, tag: (w % 5) + 1, back: w % 2 === 0 ? t + 300 : 0 });
      }
      night.gaps.push([at(2026, 11, 26, 3, 0), at(2026, 11, 26, 3, 50)], [at(2026, 11, 26, 4, 10), at(2026, 11, 26, 4, 40)], [at(2026, 11, 26, 5, 0), at(2026, 11, 26, 5, 20)]);
      sayGoodMorning(night, at(2026, 11, 26, 11, 58), PST);
      const back = dayModel([night], config, at(2026, 11, 26, 12, 30), PST).backFor(0, false);
      assert.ok(back.kind === "report");
      assert.ok(back.rows.length <= REPORT_ROWS, `${wakes}: ${back.rows.length} rows`);
      for (const row of back.rows) {
        assert.ok(smallWidth(row.value) <= REPORT_ROOM, `${row.value}: ${smallWidth(row.value)} of ${REPORT_ROOM} px`);
        assert.ok(smallWidth(row.label) <= REPORT_LABEL_ROOM, row.label);
      }
      const labels = back.rows.map((row) => row.label).filter((label) => label !== "");
      assert.deepEqual(labels, ["Woke at", "Longest", "In bed", "Awake", "Woke by", "Unlogged"].filter((label) => label !== "Awake" || wakes > 0), `${wakes}`);
      if (wakes === 40) assert.match(back.rows.map((row) => row.value).join(" "), /\+\d+ more/, "the times that did not fit are counted");
    }
  }
  for (const label of ["Got up", "Night", "Average"]) assert.ok(smallWidth(label) <= REPORT_LABEL_ROOM, label);
  assert.deepEqual(wrapParts(["a", "b"], "  ", 1), ["a  b"]);
  const long = Array.from({ length: 30 }, () => "12:59p");
  const rows = wrapParts(long, "  ", 2);
  assert.equal(rows.length, 2);
  const shown = rows.join("  ").split("  ").filter((part) => part === "12:59p").length;
  assert.ok(rows[1].endsWith(`+${30 - shown} more`), rows[1]);
});
