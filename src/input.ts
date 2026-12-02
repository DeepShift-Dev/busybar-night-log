// What a press of Start or OK means, from the bar's raw events. A button sends "press", then "short" (let go within
// 0.3 s) or "long" and a "repeat" every 0.15 s while it is held, then "release". Night Log acts on the first contact
// (a sleepy press held past 0.3 s sends no "short", and must not be lost), and counts repeats for a deliberate hold.
import { createTimer } from "./timer.ts";

export type Key = "start" | "ok";

/** A control used. */
export type Intent =
  | { readonly kind: "turn"; readonly delta: number }
  /** A short press of Back. */
  | { readonly kind: "back" }
  /** First contact of Start or OK. */
  | { readonly kind: "down"; readonly key: Key }
  /** Let go within 0.3 s. */
  | { readonly kind: "short"; readonly key: Key }
  /** Held, on the way to a hold's end (see `hold` for how far). */
  | { readonly kind: "holding"; readonly key: Key }
  /** Held to the end: about 2 s for Start, 1.5 s for OK. The press is done. */
  | { readonly kind: "held"; readonly key: Key }
  /** Let go of a press that was not done; `held` when it had become a hold. */
  | { readonly kind: "up"; readonly key: Key; readonly held: boolean };

export interface Input {
  /** What an event from the bar means; null when it means nothing on its own. */
  decode(event: BusyInputEvent): Intent | null;
  /** The press has done its work: the rest of it is ignored. */
  finish(): void;
  /** A hold on its way, and how far it has come (0 to 1); null when none is. */
  readonly hold: { readonly key: Key; readonly progress: number } | null;
  /** Whether a button is down. */
  readonly busy: boolean;
}

/** "long" comes 0.3 s into a press, then a "repeat" every 0.15 s: about 2 s and 1.5 s. */
const REPEATS: Record<Key, number> = { start: 11, ok: 8 };
/** A held press that sends no "repeat" for this long has been let go, though its "release" never came. */
const LOST_AFTER_MS = 1000;

interface Press {
  readonly key: Key;
  held: boolean;
  repeats: number;
  done: boolean;
}

/** `onLost` is called when a held press was let go without a "release" (to draw again). */
export function createInput(onLost: () => void): Input {
  let press: Press | null = null;
  const lost = createTimer();

  const watch = (): void =>
    lost.start(LOST_AFTER_MS, () => {
      press = null;
      onLost();
    });

  return {
    decode(event: BusyInputEvent): Intent | null {
      if (event.key === "encoder") return { kind: "turn", delta: event.delta };
      if (event.key === "back") return event.action === "short" ? { kind: "back" } : null;
      const key = event.key;
      if (event.action === "press") {
        press = { key, held: false, repeats: 0, done: false };
        return { kind: "down", key };
      }
      if (press === null || press.key !== key) return null;
      if (event.action === "release") {
        const was = press;
        press = null;
        lost.cancel();
        return was.done ? null : { kind: "up", key, held: was.held };
      }
      if (press.done) return null;
      if (event.action === "short") return { kind: "short", key };
      if (event.action === "long") press.held = true;
      else if (event.action === "repeat") press.repeats += 1;
      else return null;
      if (press.repeats >= REPEATS[key]) {
        press.done = true;
        lost.cancel();
        return { kind: "held", key };
      }
      watch();
      return { kind: "holding", key };
    },
    finish(): void {
      if (press !== null) press.done = true;
      lost.cancel();
    },
    get hold() {
      if (press === null || !press.held || press.done) return null;
      return { key: press.key, progress: Math.min(1, (press.repeats + 1) / (REPEATS[press.key] + 1)) };
    },
    get busy() {
      return press !== null;
    },
  };
}
