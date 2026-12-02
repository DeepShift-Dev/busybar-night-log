// The log and its rules: one record per night, and everything worked out from it (when a night begins and ends,
// what a press means, the stretches between wake-ups, the history). Pure: nothing here touches the bar or reads
// the clock, so tools/rules.test.ts runs every rule in Node.
import type { Config } from "./config.ts";
import { NOON_AFTER, eveningOf, momentOf } from "./clock.ts";

export interface Wake {
  /** When, in seconds since 1970. */
  at: number;
  /** The bar's time zone offset at that moment, in minutes, as getTimezoneOffset gives it. */
  offset: number;
  /** What woke you: 0 when not said, 1 to 5 for the settings' reasons in order. */
  tag: number;
  /** When "back in bed" was said, in seconds since 1970; 0 when it was not. */
  back: number;
}

/** A stretch the app was not running, so nothing could be logged: from, to (seconds since 1970). */
export type Gap = [number, number];

export interface Night {
  /** The evening it belongs to, as local days since 1970: a press at 1 a.m. belongs to the evening before. */
  evening: number;
  /** The offset when the night began, and when the app last saw it (at its close, once closed). */
  offset: number;
  endOffset: number;
  /** The last time the display went dark before the first wake-up; 0 when not known. */
  lightsOut: number;
  /** Good morning; 0 when it was not said. */
  up: number;
  /** When the night closed (good morning, or by itself); 0 while it is open. */
  closed: number;
  /** The last moment the app is known to have been running in this night. */
  alive: number;
  wakes: Wake[];
  gaps: Gap[];
}

/** A second press this soon after a wake-up is the same wake-up: a fumbled double press counts once. */
export const SAME_WAKE_S = 120;
export const MAX_WAKES = 40;
/** "Back in bed" closes only a wake-up this recent: an older one was surely followed by sleep. */
export const BACK_WITHIN_S = 3 * 3600;
/**
 * For this long after a wake-up the night's faint hint says how to say back in bed. After it, the app takes it that
 * you went back to bed: nothing is guessed, and the wake-up simply has no time awake (Hold OK still closes it later).
 */
export const REMIND_S = 30 * 60;
/** Until this long after bedtime, a control used before the first wake-up moves lights out; later, it does not. */
export const LIGHTS_OUT_UNTIL_S = 2 * 3600;
/** A pause in logging shorter than this is not worth telling. */
export const GAP_MIN_S = 180;
/** A night may begin (the app opened, or left open) from this long before bedtime. */
export const EARLY_START_S = 2 * 3600;
/** Opened this long after wake time with no night begun, the app shows the day. */
export const LATE_OPEN_S = 2 * 3600;
/** From this long before wake time it counts as morning: leaving ends the night, a look says how. */
export const MORNING_S = 3600;

export function newNight(evening: number, now: number, offset: number, lightsOut: boolean): Night {
  return { evening, offset, endOffset: offset, lightsOut: lightsOut ? now : 0, up: 0, closed: 0, alive: now, wakes: [], gaps: [] };
}

export function isOpen(night: Night): boolean {
  return night.closed === 0;
}

export function nightOf(nights: readonly Night[], evening: number): Night | null {
  return nights.find((night) => night.evening === evening) ?? null;
}

/** The wake-ups in time order. */
export function wakesInOrder(night: Night): Wake[] {
  return night.wakes.slice().sort((a, b) => a.at - b.at);
}

function lastWake(night: Night): Wake | null {
  const wakes = wakesInOrder(night);
  return wakes[wakes.length - 1] ?? null;
}

/**
 * The offset to write a moment of this night with: that of the latest moment known at or before it (a wake-up, or
 * the app's last sighting). A clock change at 2 a.m. thus shows the hours after it as the clock showed them.
 */
export function offsetAt(night: Night, t: number): number {
  let offset = night.offset;
  let known = -Infinity;
  for (const wake of night.wakes) {
    if (wake.at <= t && wake.at > known) {
      known = wake.at;
      offset = wake.offset;
    }
  }
  return night.alive <= t && night.alive > known ? night.endOffset : offset;
}

// ------------------------------------------------------------------ the planned night

/** Bedtime of an evening, written with the offset `offset`. */
export function bedtimeOf(evening: number, config: Config, offset: number): number {
  return momentOf(evening, config.bedtime, offset);
}

/** Wake time the morning after an evening, written with the offset `offset`. */
export function wakeTimeOf(evening: number, config: Config, offset: number): number {
  return momentOf(evening + 1, config.wake, offset);
}

/** Noon after the evening: a night nobody ended closes by itself then. */
export function noonOf(evening: number, offset: number): number {
  return momentOf(evening, NOON_AFTER, offset);
}

/**
 * The night line while the night runs: bedtime with the offset the night began with, wake time with the offset
 * of now, so both ends stay where the clock puts them across a clock change.
 */
export function liveSpan(night: Night, config: Config, offsetNow: number): Gap {
  return [bedtimeOf(night.evening, config, night.offset), wakeTimeOf(night.evening, config, offsetNow)];
}

/** Whether a night may begin now: from two hours before bedtime until two hours after wake time. */
export function inWindow(now: number, offset: number, config: Config): boolean {
  const evening = eveningOf(now, offset);
  return now >= bedtimeOf(evening, config, offset) - EARLY_START_S && now < wakeTimeOf(evening, config, offset) + LATE_OPEN_S;
}

/** Whether it is the last hour before wake time, or later. */
export function isMorning(night: Night, config: Config, now: number, offset: number): boolean {
  return now >= wakeTimeOf(night.evening, config, offset) - MORNING_S;
}

/** Whether wake time has passed. */
export function pastWakeTime(night: Night, config: Config, now: number, offset: number): boolean {
  return now >= wakeTimeOf(night.evening, config, offset);
}

// ------------------------------------------------------------------ what happens in a night

export type Logged = { kind: "new"; wake: Wake } | { kind: "same"; wake: Wake } | { kind: "full" };

/** A press at `now`: a new wake-up, the same one as a moment ago, or none because the log is full. */
export function logWake(night: Night, now: number, offset: number): Logged {
  const last = lastWake(night);
  if (last !== null && now >= last.at && now - last.at < SAME_WAKE_S) return { kind: "same", wake: last };
  if (night.wakes.length >= MAX_WAKES) return { kind: "full" };
  const wake: Wake = { at: now, offset, tag: 0, back: 0 };
  night.wakes.push(wake);
  return { kind: "new", wake };
}

export function removeWake(night: Night, wake: Wake): void {
  const at = night.wakes.indexOf(wake);
  if (at >= 0) night.wakes.splice(at, 1);
}

export type BackInBed = { kind: "closed"; wake: Wake } | { kind: "already" } | { kind: "none" };

/** "Back in bed" at `now`: closes the last wake-up if it is recent and still open. */
export function backInBed(night: Night, now: number): BackInBed {
  const last = lastWake(night);
  if (last === null || now <= last.at || now - last.at > BACK_WITHIN_S) return { kind: "none" };
  if (last.back > 0) return { kind: "already" };
  last.back = now;
  return { kind: "closed", wake: last };
}

/** Whether a hold of OK now would close the last wake-up ("back in bed"): open, and within BACK_WITHIN_S. */
export function bedOpen(night: Night, now: number): boolean {
  const last = lastWake(night);
  return last !== null && last.back === 0 && now > last.at && now - last.at <= BACK_WITHIN_S;
}

/** Whether the last wake-up is still waiting for "back in bed", and recent enough to remind of it. */
export function awaitingBed(night: Night, now: number): boolean {
  const last = lastWake(night);
  return last !== null && last.back === 0 && now >= last.at && now - last.at < REMIND_S;
}

/**
 * The display went dark after a control was used: the person was awake. Before the first wake-up, and until two
 * hours after bedtime, that moment becomes lights out. Says whether it changed.
 */
export function touchLightsOut(night: Night, config: Config, now: number): boolean {
  if (night.wakes.length > 0 || now > bedtimeOf(night.evening, config, night.offset) + LIGHTS_OUT_UNTIL_S) return false;
  night.lightsOut = now;
  return true;
}

/**
 * Begins the night of the evening `now` belongs to, or takes up again the one already there (open, or ended by
 * mistake this morning), noting the time the app was not running. Adds a new night to `nights`.
 */
export function beginNight(nights: Night[], config: Config, now: number, offset: number, byPerson: boolean): { night: Night; resumed: boolean } {
  const evening = eveningOf(now, offset);
  const found = nightOf(nights, evening);
  if (found === null) {
    const night = newNight(evening, now, offset, byPerson);
    nights.push(night);
    return { night, resumed: false };
  }
  const resumed = found.wakes.length > 0;
  const since = isOpen(found) ? found.alive : found.closed;
  if (since > 0 && now - since > GAP_MIN_S) found.gaps.push([since, now]);
  found.up = 0;
  found.closed = 0;
  found.alive = now;
  found.endOffset = offset;
  if (byPerson) touchLightsOut(found, config, now);
  return { night: found, resumed };
}

/** The app is running and saw the night at `now`. */
export function seen(night: Night, now: number, offset: number): void {
  night.alive = now;
  night.endOffset = offset;
}

/** Good morning at `now`. */
export function sayGoodMorning(night: Night, now: number, offset: number): void {
  seen(night, now, offset);
  night.up = now;
  night.closed = now;
}

/**
 * Closes a night the app was not running to end: at `at`, with the time since it was last seen not logged. With
 * `up`, the person is up (the app was opened after wake time).
 */
export function closeUnseen(night: Night, at: number, offset: number, up: boolean): void {
  if (night.alive > 0 && at - night.alive > GAP_MIN_S) night.gaps.push([night.alive, at]);
  night.endOffset = offset;
  night.closed = at;
  if (up) night.up = at;
}

/** Closes every open night whose noon has passed; says whether one was. */
export function closePastNoon(nights: readonly Night[], now: number, offset: number): boolean {
  let changed = false;
  for (const night of nights) {
    if (!isOpen(night)) continue;
    const noon = noonOf(night.evening, offset);
    if (now < noon) continue;
    closeUnseen(night, noon, offset, false);
    changed = true;
  }
  return changed;
}

/**
 * What happens as the app opens: nights past their noon are closed, and tonight's night, if it is still open after
 * wake time, ends there (the person is up; the time since the app last ran was not logged). Says whether a night
 * begins (or goes on) now, and whether the log changed.
 */
export function onOpening(nights: readonly Night[], config: Config, now: number, offset: number): { begin: boolean; changed: boolean } {
  const changed = closePastNoon(nights, now, offset);
  const tonight = nightOf(nights, eveningOf(now, offset));
  if (tonight !== null && isOpen(tonight)) {
    if (!pastWakeTime(tonight, config, now, offset)) return { begin: true, changed };
    closeUnseen(tonight, now, offset, true);
    return { begin: false, changed: true };
  }
  return { begin: tonight === null && inWindow(now, offset, config), changed };
}

/** When the app, left open in the day, may begin tonight's night by itself; null when it may already or has. */
export function nightOpensAt(nights: readonly Night[], config: Config, now: number, offset: number): number | null {
  const evening = eveningOf(now, offset);
  const opens = bedtimeOf(evening, config, offset) - EARLY_START_S;
  return nightOf(nights, evening) === null && opens > now ? opens : null;
}

/**
 * The nights as saved, made sane: one per evening (the one with more wake-ups wins), none dated after tomorrow
 * (a clock that was wrong once), in date order.
 */
export function tidyNights(nights: Night[], now: number, offset: number): Night[] {
  const latest = eveningOf(now, offset) + 1;
  const byEvening = new Map<number, Night>();
  for (const night of nights) {
    if (night.evening > latest) continue;
    const other = byEvening.get(night.evening);
    if (other === undefined || night.wakes.length > other.wakes.length) byEvening.set(night.evening, night);
  }
  return Array.from(byEvening.values()).sort((a, b) => a.evening - b.evening);
}

// ------------------------------------------------------------------ what the morning shows

function overlapsGap(night: Night, from: number, to: number): boolean {
  return night.gaps.some(([a, b]) => a < to && b > from);
}

/**
 * The stretches with no wake-up logged and the app running all through: from lights out (when known), from each
 * wake-up (or its "back in bed") to the next wake-up or good morning (when said).
 */
export function stretches(night: Night): Gap[] {
  const out: Gap[] = [];
  let from = night.lightsOut;
  for (const wake of wakesInOrder(night)) {
    if (from > 0 && wake.at > from && !overlapsGap(night, from, wake.at)) out.push([from, wake.at]);
    from = Math.max(from, wake.back > wake.at ? wake.back : wake.at);
  }
  if (from > 0 && night.up > from && !overlapsGap(night, from, night.up)) out.push([from, night.up]);
  return out;
}

/** The longest stretch of at least a minute, or null when none has both ends known. */
export function longest(night: Night): Gap | null {
  let best: Gap | null = null;
  for (const stretch of stretches(night)) if (best === null || stretch[1] - stretch[0] > best[1] - best[0]) best = stretch;
  return best !== null && best[1] - best[0] >= 60 ? best : null;
}

/** The time awake that was logged (wake-ups closed with "back in bed"), and how many were. */
export function awake(night: Night): { seconds: number; timed: number } {
  let seconds = 0;
  let timed = 0;
  for (const wake of night.wakes) {
    if (wake.back > wake.at) {
      seconds += wake.back - wake.at;
      timed += 1;
    }
  }
  return { seconds, timed };
}

/** How many wake-ups carry each of `names` tags (index 0 for the first name). */
export function tagCounts(night: Night, names: number): number[] {
  const counts = new Array<number>(names).fill(0);
  for (const wake of night.wakes) if (wake.tag >= 1 && wake.tag <= names) counts[wake.tag - 1] += 1;
  return counts;
}

/**
 * The span a past night is drawn on: from lights out to good morning where they are known, the planned night
 * where not, widened to every wake-up.
 */
export function nightSpan(night: Night, config: Config): Gap {
  let start = night.lightsOut > 0 ? night.lightsOut : bedtimeOf(night.evening, config, night.offset);
  let end = night.up > 0 ? night.up : wakeTimeOf(night.evening, config, night.endOffset);
  for (const wake of night.wakes) {
    start = Math.min(start, wake.at);
    end = Math.max(end, wake.back > 0 ? wake.back : wake.at);
  }
  return [start, end];
}

export interface History {
  /** The evenings shown, newest first, each with its night (null when none was logged). */
  readonly evenings: { evening: number; night: Night | null }[];
  readonly logged: number;
  /** Wake-ups per logged night. */
  readonly average: number;
  /** The nights with the fewest and the most wake-ups (the newer one on a tie); null with under two nights. */
  readonly fewest: Night | null;
  readonly most: Night | null;
}

/** The `count` evenings up to and including `top`, newest first. Only closed nights count. */
export function history(nights: readonly Night[], top: number, count: number): History {
  const byEvening = new Map<number, Night>();
  for (const night of nights) if (!isOpen(night)) byEvening.set(night.evening, night);
  const evenings: { evening: number; night: Night | null }[] = [];
  let total = 0;
  let fewest: Night | null = null;
  let most: Night | null = null;
  for (let evening = top; evening > top - count; evening -= 1) {
    const night = byEvening.get(evening) ?? null;
    evenings.push({ evening, night });
    if (night === null) continue;
    total += night.wakes.length;
    if (fewest === null || night.wakes.length < fewest.wakes.length) fewest = night;
    if (most === null || night.wakes.length > most.wakes.length) most = night;
  }
  const logged = evenings.filter((entry) => entry.night !== null).length;
  return {
    evenings,
    logged,
    average: logged > 0 ? total / logged : 0,
    fewest: logged >= 2 ? fewest : null,
    most: logged >= 2 ? most : null,
  };
}
