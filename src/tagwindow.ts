// The few seconds after a wake-up is logged, when a turn of the wheel says what woke you, and a last choice, Undo,
// takes it back with a press of OK. It never needs an answer. Pure, so the rules are tested in Node.
import { timeShort } from "./clock.ts";
import type { Wake } from "./nights.ts";

/**
 * What woke you, when the settings give no reasons of their own (the "What woke you" setting left empty): those who
 * wake you first, then the rest, and Other last.
 */
export const DEFAULT_REASONS: readonly string[] = ["Child", "Pets", "Bathroom", "Noise", "Other"];

/** The most reasons there can be: the wheel then stops on five and Undo. A wake-up keeps its reason as 1 to this. */
export const MAX_REASONS = 5;

/** How long the window stays open after the press, and after each turn. */
export const TAG_WINDOW_MS = 8000;

export interface TagWindow {
  readonly wake: Wake;
  /** The wheel's place: -1 none yet, then the reasons in order, then Undo. */
  choice: number;
  /** A name was given or taken: the log is saved when the window closes. */
  changed: boolean;
}

export function openWindow(wake: Wake): TagWindow {
  return { wake, choice: -1, changed: false };
}

/** Whether the wheel stands on Undo, given how many names there are. */
export function onUndo(window: TagWindow, names: number): boolean {
  return window.choice >= names;
}

/**
 * A turn of the wheel: the first one goes to the first name (or, turned back, to Undo), the next ones round the
 * names and Undo. The wake-up takes the name the wheel stands on, or none on Undo.
 */
export function turnWindow(window: TagWindow, delta: number, names: number): void {
  const choices = names + 1;
  window.choice = window.choice < 0 ? (delta > 0 ? 0 : choices - 1) : (window.choice + delta + choices) % choices;
  window.wake.tag = window.choice < names ? window.choice + 1 : 0;
  window.changed = true;
}

/**
 * The window's words in place of the night line: first what the wheel does, then the reason it stands on with how to
 * close the words, or Undo with how to carry it out. A control's name is in braces (drawn in blue).
 */
export function windowWords(window: TagWindow, names: readonly string[]): { left: string; right: string; strong: boolean } {
  if (window.choice < 0) return { left: "{Turn}: what woke you", right: "", strong: false };
  if (onUndo(window, names.length)) return { left: "Undo?", right: "Press {OK}", strong: true };
  return { left: names[window.choice], right: "{OK}: done", strong: true };
}

/** The words on the top row while the window is open: that the wake-up was logged, and when. */
export function loggedWords(wake: Wake, hour24: boolean): string {
  return `Logged ${timeShort(wake.at, wake.offset, hour24)}`;
}
