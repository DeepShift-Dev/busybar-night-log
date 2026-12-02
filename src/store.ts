// What the app keeps between launches: the nights, and whether the first-launch cards were shown. (The bar's own
// brightness, while the app has it dimmed, is kept by light.ts.) Written when something happens (a press, a name,
// good morning) and every half hour while a night runs, never more: each write rewrites the bar's flash.
//
// The nights are saved compactly, a list per night, under a version number so a later format can read this one:
//   {"v": 2, "nights": [[evening, offset, endOffset, lightsOut, up, closed, alive, wakes, gaps], ...]}
//   wakes: [[at, offset, tag, back], ...]   gaps: [[from, to], ...]
// Times are seconds since 1970, offsets minutes (as getTimezoneOffset gives them); see nights.ts for each field.
import type { Gap, Night, Wake } from "./nights.ts";
import { MAX_WAKES } from "./nights.ts";
import { MAX_REASONS } from "./tagwindow.ts";

const LOG = "log";
const HINT = "hint";
const VERSION = 2;
/** The nights kept: three weeks, of which two are shown. */
export const KEEP = 21;

/** A whole number, or 0 for anything else. */
function whole(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/** A moment: positive seconds, or 0 for none. */
function moment(value: unknown): number {
  return Math.max(0, whole(value));
}

/** A time zone offset: within a day either side, or 0. */
function offset(value: unknown): number {
  const n = whole(value);
  return Math.abs(n) <= 24 * 60 ? n : 0;
}

function wakeFrom(row: unknown): Wake | null {
  if (!Array.isArray(row)) return null;
  const at = moment(row[0]);
  if (at === 0) return null;
  const tag = whole(row[2]);
  return { at, offset: offset(row[1]), tag: tag >= 0 && tag <= MAX_REASONS ? tag : 0, back: moment(row[3]) };
}

function gapFrom(row: unknown): Gap | null {
  if (!Array.isArray(row)) return null;
  const from = moment(row[0]);
  const to = moment(row[1]);
  return from > 0 && to > from ? [from, to] : null;
}

function rows(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** A night from its saved list; null when it cannot be one. */
export function nightFrom(row: unknown): Night | null {
  if (!Array.isArray(row) || row.length < 9) return null;
  const evening = whole(row[0]);
  if (evening <= 0) return null;
  const night: Night = {
    evening,
    offset: offset(row[1]),
    endOffset: offset(row[2]),
    lightsOut: moment(row[3]),
    up: moment(row[4]),
    closed: moment(row[5]),
    alive: moment(row[6]),
    wakes: rows(row[7])
      .map(wakeFrom)
      .filter((wake): wake is Wake => wake !== null)
      .slice(0, MAX_WAKES),
    gaps: rows(row[8])
      .map(gapFrom)
      .filter((gap): gap is Gap => gap !== null),
  };
  // A close before the last wake-up cannot be: the night is taken as open, to be closed again properly.
  if (night.closed > 0 && night.wakes.some((wake) => wake.at > night.closed)) night.closed = 0;
  return night;
}

export function nightRow(night: Night): unknown[] {
  return [
    night.evening,
    night.offset,
    night.endOffset,
    night.lightsOut,
    night.up,
    night.closed,
    night.alive,
    night.wakes.map((wake) => [wake.at, wake.offset, wake.tag, wake.back]),
    night.gaps,
  ];
}

/** The nights as saved; none the first time, or if what is saved cannot be read. */
export function loadNights(): Night[] {
  try {
    const text = localStorage.getItem(LOG);
    if (text === null || text === "") return [];
    const saved = JSON.parse(text) as { v?: unknown; nights?: unknown };
    if (saved.v !== VERSION) return [];
    return rows(saved.nights)
      .map(nightFrom)
      .filter((night): night is Night => night !== null);
  } catch {
    return [];
  }
}

/** Saves the nights, keeping the newest KEEP; drops the older ones from the list it is given. */
export function saveNights(nights: Night[]): void {
  nights.sort((a, b) => a.evening - b.evening);
  if (nights.length > KEEP) nights.splice(0, nights.length - KEEP);
  localStorage.setItem(LOG, JSON.stringify({ v: VERSION, nights: nights.map(nightRow) }));
}

export function hintSeen(): boolean {
  try {
    return localStorage.getItem(HINT) !== null;
  } catch {
    return true;
  }
}

export function markHintSeen(): void {
  localStorage.setItem(HINT, "1");
}
