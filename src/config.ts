// The app's settings: the planned night (bedtime and wake time, the ends of the night line), what the display shows
// at night, whether the bar is dimmed, the reasons to tag a wake-up with, the sounds, the clock's form and when the
// first-launch tips show. Read at the start and again every few seconds, so a change made in the BUSY Bar's web page
// arrives without a restart.
import { loadValues } from "@shared/settings";
import { DEFAULT_REASONS, MAX_REASONS } from "./tagwindow.ts";

export type NightShow = "line" | "clock" | "dark";
/** When the first-launch tips show: the first time the app opens, or every time. */
export type ShowTips = "once" | "always";

export interface Config {
  /** Bedtime in minutes after the evening's midnight: 22:30 is 1350, 1:00 a.m. is 1500. */
  readonly bedtime: number;
  /** Wake time in minutes after the morning's midnight. */
  readonly wake: number;
  readonly show: NightShow;
  readonly dim: boolean;
  /** One to five reasons a wake-up can be tagged with ("what woke you"). */
  readonly tags: readonly string[];
  readonly sound: boolean;
  readonly hour24: boolean;
  readonly tips: ShowTips;
}

const MAX_TAG = 8;
const TAGS = DEFAULT_REASONS;

export const DEFAULTS: Config = {
  bedtime: 22 * 60 + 30,
  wake: 6 * 60 + 30,
  show: "line",
  dim: true,
  tags: TAGS,
  sound: false,
  hour24: false,
  tips: "once",
};

/** "2230" as minutes; a time before noon is taken as after midnight when `evening` is set. */
function minutes(value: unknown, evening: boolean, fallback: number): number {
  if (typeof value !== "string" || !/^\d{4}$/.test(value)) return fallback;
  const h = Number(value.slice(0, 2));
  const m = Number(value.slice(2));
  if (h > 23 || m > 59) return fallback;
  const total = h * 60 + m;
  return evening && h < 12 ? total + 24 * 60 : total;
}

/** A reason as the BUSY Bar's fonts can draw it: printable ASCII only, trimmed and cut short. */
function clean(value: string): string {
  let out = "";
  for (const letter of value) {
    const code = letter.charCodeAt(0);
    if (code >= 32 && code <= 126) out += letter;
  }
  return out.trim().slice(0, MAX_TAG).trim();
}

function tagsFrom(value: unknown): readonly string[] {
  if (typeof value !== "string") return TAGS;
  const names = value
    .split(",")
    .map(clean)
    .filter((name) => name !== "")
    .slice(0, MAX_REASONS);
  return names.length > 0 ? names : TAGS;
}

/** The settings as saved; null when the BUSY Bar did not answer. */
export async function loadConfig(): Promise<Config | null> {
  const values = await loadValues();
  if (values === null) return null;
  const show = values.show === "clock" || values.show === "dark" ? values.show : "line";
  return {
    bedtime: minutes(values.bedtime, true, DEFAULTS.bedtime),
    wake: minutes(values.wake, false, DEFAULTS.wake),
    show,
    dim: values.dim !== false,
    tags: tagsFrom(values.tags),
    sound: values.sound === true,
    hour24: values.hour24 === true,
    tips: values.show_tips === "always" ? "always" : "once",
  };
}

export function sameConfig(a: Config, b: Config): boolean {
  return (
    a.bedtime === b.bedtime &&
    a.wake === b.wake &&
    a.show === b.show &&
    a.dim === b.dim &&
    a.sound === b.sound &&
    a.hour24 === b.hour24 &&
    a.tips === b.tips &&
    a.tags.length === b.tags.length &&
    a.tags.every((name, i) => name === b.tags[i])
  );
}
