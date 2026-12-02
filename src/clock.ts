// Times as the app keeps and writes them.
//
// Every moment is kept as whole seconds since 1970 (the same everywhere), with the time zone offset the bar had
// at that moment (minutes, as getTimezoneOffset gives it: 480 for UTC-8). A time is written from the two, so it
// reads as the bar's clock read when it happened, even if the offset changed since (a clock change at 2 a.m.).
// Durations come from the seconds alone, so they are right across midnight and clock changes.

export const DAY = 86400;
/** The night closes by itself at noon: minutes after the evening's midnight. */
export const NOON_AFTER = 36 * 60;
/** Before this the bar's clock has not been set (seconds since 1970: Jan 1, 2025). */
const CLOCK_SET = 1735689600;

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

export function clockIsSet(t: number): boolean {
  return t >= CLOCK_SET;
}

/** The local wall clock as seconds, as if local time were UTC. */
function wall(t: number, off: number): number {
  return t - off * 60;
}

/** The local date as days since 1970. */
export function localDay(t: number, off: number): number {
  return Math.floor(wall(t, off) / DAY);
}

/** Minutes since local midnight. */
export function minuteOfDay(t: number, off: number): number {
  const s = wall(t, off) - localDay(t, off) * DAY;
  return Math.floor(s / 60);
}

/** The evening a moment belongs to: a moment before noon belongs to the evening before. */
export function eveningOf(t: number, off: number): number {
  return localDay(t, off) - (minuteOfDay(t, off) < 12 * 60 ? 1 : 0);
}

/** The moment `minutes` after the midnight that starts day `d` (may run past 24 hours into the next day). */
export function momentOf(d: number, minutes: number, off: number): number {
  return d * DAY + minutes * 60 + off * 60;
}

const two = (n: number): string => (n < 10 ? `0${n}` : String(n));

function hourMinute(t: number, off: number): [number, number] {
  const m = minuteOfDay(t, off);
  return [Math.floor(m / 60), m % 60];
}

/**
 * The short form for lists of a night's times: before noon plain ("3:40"), from noon on with a "p" ("11:40p").
 * On a 24-hour clock "3:40", "23:40".
 */
export function timeShort(t: number, off: number, hour24: boolean): string {
  const [h, m] = hourMinute(t, off);
  if (hour24) return `${h}:${two(m)}`;
  return `${h % 12 === 0 ? 12 : h % 12}:${two(m)}${h < 12 ? "" : "p"}`;
}

/** An hour mark's label: "10p", "12a", "2a"; "22", "0", "2" on a 24-hour clock. */
export function hourLabel(hour: number, hour24: boolean): string {
  const h = ((hour % 24) + 24) % 24;
  if (hour24) return String(h);
  return `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "a" : "p"}`;
}

/** "3h 28m", "45 min", "under 1 min". */
export function duration(seconds: number): string {
  const minutes = Math.round(Math.max(0, seconds) / 60);
  if (minutes < 1) return "under 1 min";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}h ${two(minutes % 60)}m`;
}

/** A short form for little room: "1 min" at least, "12 min", "1h 05m". */
export function minutesShort(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${two(minutes % 60)}m`;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Day `d` (days since 1970) as "Mon 23". */
export function dayName(d: number): string {
  // Jan 1, 1970 was a Thursday.
  const weekday = DAYS[(((d + 4) % 7) + 7) % 7];
  return `${weekday} ${new Date(d * DAY * 1000).getUTCDate()}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Day `d` (days since 1970) in full: "Sun Nov 29". */
export function dateName(d: number): string {
  const date = new Date(d * DAY * 1000);
  return `${DAYS[(((d + 4) % 7) + 7) % 7]} ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

/** The weekday's first letter of day `d`. */
export function dayLetter(d: number): string {
  return DAYS[(((d + 4) % 7) + 7) % 7].charAt(0);
}

/** The offset a time stamp ends with ("-08:00" is 480, "+05:30" is -330); null when it carries none. */
export function offsetFromStamp(stamp: string): number | null {
  const match = /([+-])(\d\d):?(\d\d)$/.exec(stamp);
  if (match === null) return stamp.endsWith("Z") ? 0 : null;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === "-" ? minutes : -minutes;
}
