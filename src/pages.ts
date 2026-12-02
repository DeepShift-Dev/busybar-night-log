// The day's pages for one night: the night just gone (led by its count beside its line, then its details, the colours'
// key and the two weeks), or an earlier night picked by its date (its count and details); the nights to pick from; and
// what the back display shows beside the page that is showing: the night's whole report, or beside the two weeks
// their chart. Pure: it is given the log, the settings and the time, so the tests can check it.
import type { Config } from "./config.ts";
import { dateName, dayLetter, dayName, duration, hourLabel, localDay, timeShort } from "./clock.ts";
import { awake, history, isOpen, longest, nightSpan, offsetAt, tagCounts, wakesInOrder, type History, type Night } from "./nights.ts";
import { REPORT_ROOM, REPORT_ROWS, type BackDay, type ReportRow } from "./back.ts";
import { AMBER, GOLD, MOON, TAG_COLORS, WHITE } from "./draw.ts";
import { LOOK_TIP } from "./tips.ts";
import { KEY_PAGE, textPage, type LineView, type Page } from "./views.ts";
import { smallWidth } from "./widths.ts";

/** How many evenings the history covers. */
const NIGHTS_SHOWN = 14;
/** Hour labels on the back display's line: every this many hours. */
const LABEL_EVERY_H = 2;

export interface Item {
  readonly page: Page;
  /** The night the back display shows beside this page; null before the first night. */
  readonly night: Night | null;
  /** A page about the two weeks: the back display shows their chart beside it, not the night's report. */
  readonly chart?: boolean;
}

/** A night to pick by its date: "Sun Nov 29", and its count. */
export interface Choice {
  readonly title: string;
  readonly text: string;
}

export interface DayModel {
  /** The night's pages, which cycle by themselves and with the wheel. */
  readonly items: readonly Item[];
  /** How many nights there are to show (the ended nights saved), and how many back from the newest this one is. */
  readonly nights: number;
  readonly back: number;
  /** The nights to pick from by their dates, oldest first: choice `i` is `nights - 1 - i` back from the newest. */
  readonly choices: readonly Choice[];
  /** The back display for each page, by its place; its help line says Start goes on while the pages are paused. */
  backFor(index: number, paused: boolean): BackDay;
  /** The back display while a night is being picked: the report of choice `choice`, and how to pick. */
  pickBack(choice: number): BackDay;
}

export function countText(count: number): string {
  if (count === 0) return "No wake-ups";
  return count === 1 ? "1 wake-up" : `${count} wake-ups`;
}

/** The whole hours between two moments, as the clock showed them with offset `offset`. */
export function hoursBetween(start: number, end: number, offset: number): number[] {
  const out: number[] = [];
  for (let t = Math.ceil((start - offset * 60) / 3600) * 3600 + offset * 60; t < end && out.length < 24; t += 3600) {
    if (t > start) out.push(t);
  }
  return out;
}

/** A past night's line: from lights out (or bedtime) to good morning (or wake time), the longest stretch in gold. */
export function pastLine(night: Night, config: Config): LineView {
  const [start, end] = nightSpan(night, config);
  return { start, end, now: 0, wakes: wakesInOrder(night), hours: hoursBetween(start, end, night.offset), best: longest(night), reveal: 0 };
}

interface Context {
  readonly config: Config;
  /** Yesterday's local date: the evening called "Last night". */
  readonly yesterday: number;
}

const nameOf = (night: Night, ctx: Context): string => (night.evening === ctx.yesterday ? "Last night" : dayName(night.evening));

/** A moment of the night as the clock showed it then. */
const at = (night: Night, t: number, ctx: Context): string => timeShort(t, offsetAt(night, t), ctx.config.hour24);

const timesOf = (night: Night, ctx: Context): string =>
  wakesInOrder(night)
    .map((wake) => timeShort(wake.at, wake.offset, ctx.config.hour24))
    .join(" ");

function heroPage(night: Night, ctx: Context): Page {
  return { kind: "hero", count: night.wakes.length, label: dayName(night.evening), line: pastLine(night, ctx.config) };
}

/** Among the pages when there is another night to go to: Hold OK, pick a night. */
const LOOK_PAGE: Page = { kind: "tip", tip: LOOK_TIP };

/** The pages about one night, after its hero: when, the longest stretch, in bed, awake, what woke you, gaps. */
function detailPages(night: Night, ctx: Context): Page[] {
  const pages: Page[] = [];
  // Each with the night's date at its top right; the labels beside an icon are short enough to leave it room.
  const date = dayName(night.evening);
  const datedPage = (icon: string | null, label: string, value: string, color = WHITE): Page => ({ kind: "text", icon, label, value, color, small: false, date });
  // No icon on the times: the room goes to them, and three fit without scrolling.
  if (night.wakes.length > 0) pages.push(datedPage(null, "Woke at", timesOf(night, ctx)));
  const best = longest(night);
  if (best !== null) {
    pages.push(datedPage("zz", "Longest", `${duration(best[1] - best[0])}  (${at(night, best[0], ctx)} to ${at(night, best[1], ctx)})`, GOLD));
  }
  // When you went to bed (the display went dark for the night) and got up (good morning), whichever are known.
  const bed = night.lightsOut > 0 ? at(night, night.lightsOut, ctx) : null;
  const up = night.up > 0 ? at(night, night.up, ctx) : null;
  // "10:35p - 6:50": with "to", one night in ten (an hour of two digits at both ends) was too wide to stand still.
  if (bed !== null && up !== null) pages.push(datedPage(null, "In bed", `${bed} - ${up}`));
  else if (bed !== null) pages.push(datedPage(null, "In bed from", bed));
  else if (up !== null) pages.push(datedPage(null, "Got up", up));
  const woke = awake(night);
  if (woke.timed > 0) {
    const of = woke.timed < night.wakes.length ? `  (${woke.timed} of ${night.wakes.length} timed)` : "";
    pages.push(datedPage("eye", "Awake", `${duration(woke.seconds)}${of}`));
  }
  const tags = tagCounts(night, ctx.config.tags.length);
  if (tags.some((count) => count > 0)) {
    const names = ctx.config.tags
      .map((name, i) => ({ text: `${name} ${tags[i]}`, color: TAG_COLORS[i + 1], count: tags[i] }))
      .filter((name) => name.count > 0)
      .map(({ text, color }) => ({ text, color }));
    pages.push({ kind: "names", icon: "why", label: "Woke by", names, date });
  }
  if (night.gaps.length > 0) {
    const gaps = night.gaps.map(([a, b]) => `${at(night, a, ctx)}-${at(night, b, ctx)}`).join("  ");
    pages.push(datedPage("gap", "Unlogged", gaps, AMBER));
  }
  return pages;
}

/** The two weeks: the average, then the fewest and the most. */
function historyPages(past: History): Page[] {
  const pages: Page[] = [];
  if (past.logged >= 2) pages.push(textPage("chart", `Last ${past.logged} nights`, `${past.average.toFixed(1)} a night`));
  const { fewest, most } = past;
  if (fewest !== null && most !== null && fewest.wakes.length !== most.wakes.length) {
    const line = (word: string, night: Night): string => `${word}: ${night.wakes.length} on ${dayName(night.evening)}`;
    pages.push(textPage(null, line("Fewest", fewest), line("Most", most), WHITE, true));
  }
  return pages;
}

/** A line of the report: its label, its value in parts, the most rows it may take, and what goes between parts. */
interface Fact {
  readonly label: string;
  readonly parts: readonly string[];
  readonly most: number;
  readonly sep: string;
}

/**
 * Parts laid in rows within REPORT_ROOM, `sep` between them, in at most `rows` rows; when they do not all fit, the
 * last row ends with how many more there were ("+3 more").
 */
export function wrapParts(parts: readonly string[], sep: string, rows: number): string[] {
  const fits = (line: string): boolean => smallWidth(line) <= REPORT_ROOM;
  const out: string[] = [];
  let line = "";
  let i = 0;
  for (; i < parts.length; i += 1) {
    const next = line === "" ? parts[i] : `${line}${sep}${parts[i]}`;
    if (line === "" || fits(next)) {
      line = next;
      continue;
    }
    if (out.length + 1 >= rows) break;
    out.push(line);
    line = parts[i];
  }
  if (i < parts.length) {
    // The last row: as many parts as leave room for the count of the rest.
    const row = line.split(sep);
    let more = parts.length - i;
    while (row.length > 1 && !fits(`${row.join(sep)}${sep}+${more} more`)) {
      row.pop();
      more += 1;
    }
    line = `${row.join(sep)}${sep}+${more} more`;
  }
  if (line !== "") out.push(line);
  return out;
}

/**
 * The night's whole report for the back display, a fact a row (the label beside the first row only): when you woke,
 * the longest stretch, in bed, the time awake, what woke you, the gaps, and the two weeks' average when a row is left.
 * The times, the reasons and the gaps take more rows when there are rows to spare.
 */
function reportRows(night: Night, ctx: Context, past: History): ReportRow[] {
  const facts: Fact[] = [];
  const both = "  ";
  if (night.wakes.length > 0) facts.push({ label: "Woke at", parts: timesOf(night, ctx).split(" "), most: 3, sep: both });
  const best = longest(night);
  if (best !== null) facts.push({ label: "Longest", parts: [duration(best[1] - best[0]), `(${at(night, best[0], ctx)} to ${at(night, best[1], ctx)})`], most: 1, sep: both });
  const bed = night.lightsOut > 0 ? at(night, night.lightsOut, ctx) : null;
  const up = night.up > 0 ? at(night, night.up, ctx) : null;
  if (bed !== null && up !== null) facts.push({ label: "In bed", parts: [`${bed} to ${up}`, `(${duration(night.up - night.lightsOut)})`], most: 1, sep: both });
  else if (bed !== null) facts.push({ label: "In bed", parts: [`from ${bed}`], most: 1, sep: both });
  else if (up !== null) facts.push({ label: "Got up", parts: [up], most: 1, sep: both });
  const woke = awake(night);
  if (woke.timed > 0) {
    const of = woke.timed < night.wakes.length ? [`(${woke.timed} of ${night.wakes.length} timed)`] : [];
    facts.push({ label: "Awake", parts: [duration(woke.seconds), ...of], most: 1, sep: both });
  }
  const tags = tagCounts(night, ctx.config.tags.length);
  const names = ctx.config.tags.map((name, i) => `${name} ${tags[i]}`).filter((_, i) => tags[i] > 0);
  if (names.length > 0) facts.push({ label: "Woke by", parts: names, most: 2, sep: both });
  if (night.gaps.length > 0) facts.push({ label: "Unlogged", parts: night.gaps.map(([a, b]) => `${at(night, a, ctx)}-${at(night, b, ctx)}`), most: 2, sep: both });
  if (facts.length === 0) facts.push({ label: "Night", parts: ["Nothing else logged"], most: 1, sep: both });

  // A row each, then the rows left to the facts that can use them, in order; the average takes a row still left.
  const rows = facts.map(() => 1);
  let spare = REPORT_ROWS - facts.length;
  facts.forEach((fact, i) => {
    const need = Math.min(fact.most, wrapParts(fact.parts, fact.sep, fact.most).length);
    const more = Math.max(0, Math.min(spare, need - 1));
    rows[i] += more;
    spare -= more;
  });
  const out: ReportRow[] = [];
  facts.forEach((fact, i) => wrapParts(fact.parts, fact.sep, rows[i]).forEach((value, row) => out.push({ label: row === 0 ? fact.label : "", value })));
  if (spare > 0 && past.logged >= 2) out.push({ label: "Average", value: `${past.average.toFixed(1)} a night, last ${past.logged} nights` });
  return out.slice(0, REPORT_ROWS);
}

/**
 * The back display's two help lines in the day, two controls each (no more fit): the presses, then the hold and Back.
 * Paused, Start goes on; on an earlier night, Back comes back to last night. Before the first night, how to begin.
 */
export const HELP_DAY = "START: PAUSE   OK: REPLAY";
export const HELP_PAUSED = "START: GO ON   OK: REPLAY";
export const HELP_HOLDS = "HOLD OK: PICK NIGHT   BACK: LEAVE";
export const HELP_HOLDS_BACK = "HOLD OK: PICK NIGHT   BACK: LAST NIGHT";
export const HELP_EMPTY = "HOLD START: BEGIN NIGHT   BACK: LEAVE";
/** While a night is picked by its date: the wheel, the presses that open it, and Back. */
export const HELP_PICK: readonly string[] = ["TURN: PICK NIGHT   START: OPEN", "OK: OPEN   BACK: CANCEL"];

/** Each page shows this long while the pages cycle, or longer when a line of it scrolls, until its end has been read. */
const CYCLE_PAGE_MS = 4000;
/** No page waits longer than this (a night of many wake-ups has a long line of times): the wheel shows the rest. */
const CYCLE_PAGE_MAX_MS = 12000;

/** How long one page shows while the pages cycle: long enough to read, within bounds. */
export function cyclePageMs(readMs: number): number {
  return Math.min(CYCLE_PAGE_MAX_MS, Math.max(CYCLE_PAGE_MS, readMs));
}

/** A turn of the wheel over a night's pages, round and round: the page it lands on, and whether it went past an end. */
export function cyclePage(index: number, delta: number, count: number): { index: number; wrapped: boolean } {
  if (count <= 1) return { index: 0, wrapped: delta !== 0 };
  const raw = index + delta;
  return { index: ((raw % count) + count) % count, wrapped: raw < 0 || raw >= count };
}

/** The pages of the night `back` nights before the newest (kept within the nights saved), and the back display. */
export function dayModel(nights: readonly Night[], config: Config, now: number, offset: number, back = 0): DayModel {
  const ctx: Context = { config, yesterday: localDay(now, offset) - 1 };
  const closed = nights.filter((night) => !isOpen(night));
  const newest = closed[closed.length - 1] ?? null;
  const steps = closed.length === 0 ? 0 : Math.max(0, Math.min(closed.length - 1, back));
  const shown = closed[closed.length - 1 - steps] ?? null;
  const top = Math.max(newest?.evening ?? ctx.yesterday, ctx.yesterday);
  const past = history(nights, top, NIGHTS_SHOWN);
  const items: Item[] = [];
  if (shown === null) {
    items.push({ page: textPage("moon", "No nights yet", "{Hold Start}: night", MOON), night: null });
  } else {
    // The night's count beside its line, then its own pages; for the newest, what the colours mean and the two weeks.
    items.push({ page: heroPage(shown, ctx), night: shown });
    for (const page of detailPages(shown, ctx)) items.push({ page, night: shown });
    if (shown === newest) items.push({ page: KEY_PAGE, night: shown });
    if (closed.length > 1) items.push({ page: LOOK_PAGE, night: shown });
    if (shown === newest) for (const page of historyPages(past)) items.push({ page, night: shown, chart: true });
  }
  const bars = past.evenings
    .slice()
    .reverse()
    .map((entry) => ({ count: entry.night === null ? null : entry.night.wakes.length, letter: dayLetter(entry.evening), selected: false }));

  /** The report of a night: its date and count above, "Last night" at the right for the night just gone. */
  const report = (night: Night, help: readonly string[]): BackDay => ({
    kind: "report",
    title: `${dateName(night.evening)}: ${countText(night.wakes.length)}`,
    right: night.evening === ctx.yesterday ? "Last night" : "",
    rows: reportRows(night, ctx, past),
    help,
  });

  const backFor = (index: number, paused: boolean): BackDay => {
    const item = items[index] ?? null;
    const shown = item?.night ?? null;
    if (shown === null) return { kind: "empty", title: "Night Log", right: "", help: ["", HELP_EMPTY] };
    const help = [paused ? HELP_PAUSED : HELP_DAY, steps > 0 ? HELP_HOLDS_BACK : HELP_HOLDS];
    if (item?.chart !== true) return report(shown, help);
    const line = pastLine(shown, config);
    const labels = line.hours
      .map((t) => ({ t, hour: Math.round((t - offsetAt(shown, t) * 60) / 3600) }))
      .filter(({ hour }) => ((hour % LABEL_EVERY_H) + LABEL_EVERY_H) % LABEL_EVERY_H === 0)
      .map(({ t, hour }) => ({ t, text: hourLabel(hour, config.hour24) }))
      // The night the clocks go back has the same hour twice: it is labelled once.
      .filter((label, i, all) => i === 0 || label.text !== all[i - 1].text);
    return {
      kind: "chart",
      title: `${nameOf(shown, ctx)}: ${countText(shown.wakes.length)}`,
      right: past.logged >= 2 ? `Avg ${past.average.toFixed(1)}` : "",
      line,
      labels,
      bars: bars.map((bar, i) => ({ ...bar, selected: past.evenings[past.evenings.length - 1 - i].evening === shown.evening })),
      average: past.logged >= 2 ? past.average : null,
      help,
    };
  };
  const choices = closed.map((night) => ({ title: dateName(night.evening), text: countText(night.wakes.length) }));
  const pickBack = (choice: number): BackDay => {
    const night = closed[Math.max(0, Math.min(closed.length - 1, choice))] ?? null;
    return night === null ? { kind: "empty", title: "Night Log", right: "", help: ["", HELP_EMPTY] } : report(night, HELP_PICK);
  };
  return { items, nights: closed.length, back: steps, choices, backFor, pickBack };
}
