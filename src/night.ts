// The night: the display almost dark, a press logs a wake-up (and says so), a turn says what woke you or looks at the
// night, a hold says back in bed or good morning, and Back asks before it leaves. After a wake-up the faint hint says
// how to say back in bed, for half an hour. The rules are nights.ts's; this is what the person sees
// and what each control does while a night runs.
import type { App } from "./app.ts";
import { clockIsSet, minutesShort, nowSeconds, timeShort } from "./clock.ts";
import type { Intent } from "./input.ts";
import {
  MAX_WAKES,
  awaitingBed,
  backInBed,
  bedOpen,
  closeUnseen,
  isMorning,
  liveSpan,
  logWake,
  noonOf,
  removeWake,
  sayGoodMorning,
  touchLightsOut,
  wakesInOrder,
  type Night,
  type Wake,
} from "./nights.ts";
import { hoursBetween } from "./pages.ts";
import type { Element } from "./screen.ts";
import { TAG_WINDOW_MS, loggedWords, onUndo, openWindow, turnWindow, windowWords, type TagWindow } from "./tagwindow.ts";
import { createTimer } from "./timer.ts";
import { nightBack } from "./back.ts";
import { frontX } from "./draw.ts";
import { NIGHT_HINT, NIGHT_REMIND, nightFront, type LineView, type NightView } from "./views.ts";
import { offsetNow, readOffset } from "./zone.ts";

/** A look at the night with the wheel. In the last hour before wake time it has a second part. */
const PEEK_MS = 3500;
const CARD_MS = 5000;
const NOTE_MS = 3000;
const LEAVE_MS = 4000;
const RIPPLE_MS = 1200;
/** A name given with the wheel is saved at once, then at most this often while the wheel goes on turning. */
const SAVE_EVERY_MS = 2000;
/** While a night runs, the app notes this often that it is still running, so the morning knows when logging stopped. */
const HEARTBEAT_S = 1800;

const GOODNIGHT = { title: "Goodnight", text: "{Start}: log a wake" };

/** What shows for a few seconds after a control, over the dark night. */
type Overlay =
  | { kind: "logged"; window: TagWindow }
  | { kind: "peek"; second: boolean }
  | { kind: "note"; left: string; right: string }
  | { kind: "card"; title: string; text: string }
  | { kind: "leave" };

export interface NightMode {
  readonly night: Night;
  /** Both displays. */
  frame(): Element[];
  /** A control used at night. */
  handle(intent: Intent): void;
  /** "Goodnight", or "Still logging" when the night already has wake-ups. */
  greet(resumed: boolean): void;
  /** The minute's work: the half-hourly note, and noon. Says whether the night closed. */
  tick(): boolean;
  /** Leaving the app: in the last hour before wake time that is good morning. */
  farewell(): void;
  stop(): void;
}

/** `touched` says whether a person began the night (it was not begun by itself). */
export function createNightMode(
  app: App,
  night: Night,
  touched: boolean,
  events: { morning(count: number): void; leave(): void },
): NightMode {
  let overlay: Overlay | null = null;
  /** A control was used since the display last went dark: the person is awake. */
  let awake = touched;
  /** The wake-up the press now down logged, taken back if the press becomes a hold. */
  let created: Wake | null = null;
  /**
   * A press that waits for its end before it logs: OK while a wake-up is open (its hold says back in bed), Start near
   * wake time (its hold says good morning). Let go at once, it logs; held, it does the hold and logs nothing.
   */
  let pending: "start" | "ok" | null = null;
  let ripple: { x: number; turn: number } | null = null;
  let ripples = 0;
  const overlayTimer = createTimer();
  const rippleTimer = createTimer();
  const saveTimer = createTimer();
  /** When a name given with the wheel was last saved (ms since 1970). */
  let savedAt = 0;

  /**
   * Saves a name given with the wheel: the first change at once, then at most every 2 s, so an app closed from
   * outside keeps it and the flash is written rarely.
   */
  const saveName = (): void => {
    const wait = savedAt + SAVE_EVERY_MS - Date.now();
    if (wait <= 0) {
      savedAt = Date.now();
      app.save();
    } else if (!saveTimer.pending) {
      saveTimer.start(wait, () => {
        savedAt = Date.now();
        app.save();
      });
    }
  };

  const line = (): LineView => {
    const [start, end] = liveSpan(night, app.config(), offsetNow());
    return { start, end, now: nowSeconds(), wakes: wakesInOrder(night), hours: hoursBetween(start, end, night.offset), best: null, reveal: 0 };
  };

  const morning = (): boolean => isMorning(night, app.config(), nowSeconds(), offsetNow());

  /** A hold on its way, from the first touch of a press that waits (its bar at the start), or null. */
  const holding = (): { key: "start" | "ok"; progress: number } | null => {
    const hold = app.input.hold;
    if (hold !== null) return hold;
    return pending !== null && app.input.busy ? { key: pending, progress: 0 } : null;
  };

  const top = (): { left: string; right: string } | null => {
    const hold = holding();
    // The bar under the words grows while the hold lasts; letting go before its end keeps the night as it was.
    if (hold !== null) return { left: hold.key === "start" ? "Good morning?" : "Back in bed?", right: "" };
    if (overlay === null) return null;
    const config = app.config();
    switch (overlay.kind) {
      case "logged":
        return { left: loggedWords(overlay.window.wake, config.hour24), right: "" };
      case "peek": {
        if (overlay.second) return { left: "{Hold Start}:", right: "morning" };
        const count = night.wakes.length;
        return { left: timeShort(nowSeconds(), offsetNow(), config.hour24), right: count === 0 ? "None yet" : `${count} so far` };
      }
      case "note":
        return { left: overlay.left, right: overlay.right };
      default:
        return null;
    }
  };

  /** Just after a press, once the line has rippled at the new tick: what the wheel does, or what it stands on. */
  const bottom = (): NightView["bottom"] => {
    if (overlay === null || overlay.kind !== "logged" || holding() !== null) return null;
    if (ripple !== null && overlay.window.choice < 0) return null;
    return windowWords(overlay.window, app.config().tags);
  };

  const card = (): { title: string; text: string } | null => {
    if (overlay === null || holding() !== null) return null;
    if (overlay.kind === "card") return { title: overlay.title, text: overlay.text };
    if (overlay.kind === "leave") return { title: "{Back} again:", text: morning() ? "good morning" : "stop logging" };
    return null;
  };

  const view = (): NightView => ({
    show: app.config().show,
    line: line(),
    clock: timeShort(nowSeconds(), offsetNow(), app.config().hour24),
    top: top(),
    bottom: bottom(),
    hint: awaitingBed(night, nowSeconds()) ? NIGHT_REMIND : NIGHT_HINT,
    hold: holding()?.progress ?? null,
    ripple,
    card: card(),
    tagging: overlay !== null && overlay.kind === "logged" && holding() === null,
  });

  /** The display goes dark again. Before the first wake-up, that moment may be lights out. */
  const endOverlay = (): void => {
    overlayTimer.cancel();
    const named = overlay !== null && overlay.kind === "logged" && overlay.window.changed;
    overlay = null;
    if ((awake && touchLightsOut(night, app.config(), nowSeconds())) || named) app.save();
    awake = false;
    app.draw();
  };

  const show = (next: Overlay, ms: number): void => {
    overlay = next;
    overlayTimer.start(ms, endOverlay);
    app.draw();
  };

  const note = (left: string, right = ""): void => show({ kind: "note", left, right }, NOTE_MS);

  const showLogged = (wake: Wake, fresh: boolean): void => {
    if (fresh) {
      ripples += 1;
      ripple = { x: frontX(line(), wake.at), turn: ripples };
      rippleTimer.start(RIPPLE_MS, () => {
        ripple = null;
        app.draw();
      });
    }
    show({ kind: "logged", window: openWindow(wake) }, TAG_WINDOW_MS);
  };

  /** A press: the wake-up it logged, or null when it was part of the last one or nothing was logged. */
  const tap = (): Wake | null => {
    const now = nowSeconds();
    if (!clockIsSet(now)) {
      show({ kind: "card", title: "Clock not set", text: "Try again soon" }, CARD_MS);
      return null;
    }
    const logged = logWake(night, now, offsetNow());
    if (logged.kind === "full") {
      // Nothing more can be logged tonight: what happened, and the next step.
      show({ kind: "card", title: `Log full: ${MAX_WAKES} a night`, text: "{Hold Start}: morning" }, CARD_MS);
      return null;
    }
    if (logged.kind === "same") {
      // A name the wheel gave it is saved before its words show again.
      if (overlay !== null && overlay.kind === "logged" && overlay.window.changed) app.save();
      showLogged(logged.wake, false);
      return null;
    }
    app.save();
    showLogged(logged.wake, true);
    const wake = logged.wake;
    // The offset is checked with the bar: if the clocks just changed, the wake-up takes the new one.
    void readOffset()
      .then((changed) => {
        if (!changed || night.wakes.indexOf(wake) < 0) return;
        wake.offset = offsetNow();
        app.save();
        app.draw();
      })
      .catch(app.report);
    return wake;
  };

  /** Takes a wake-up back out, with its ripple. The caller saves. */
  const forget = (wake: Wake): void => {
    removeWake(night, wake);
    ripple = null;
    rippleTimer.cancel();
  };

  const undo = (wake: Wake): void => {
    forget(wake);
    app.save();
    app.player.play("undo");
    const count = night.wakes.length;
    note("Undone", count === 0 ? "None yet" : `${count} so far`);
  };

  const sayBackInBed = (): void => {
    const now = nowSeconds();
    const result = backInBed(night, now);
    app.save();
    if (result.kind === "closed") note("Back in bed", minutesShort(now - result.wake.at));
    else if (result.kind === "already") note("Already back", "in bed");
    else note("Nothing to close");
  };

  const goodMorning = (): void => {
    sayGoodMorning(night, nowSeconds(), offsetNow());
    app.save();
    events.morning(night.wakes.length);
  };

  /** The wheel: what woke you, right after a press; otherwise a look at the night. */
  const turn = (delta: number): void => {
    if (overlay !== null && overlay.kind === "logged") {
      turnWindow(overlay.window, delta, app.config().tags.length);
      saveName();
      overlayTimer.start(TAG_WINDOW_MS, endOverlay);
      app.draw();
      return;
    }
    const second = morning();
    overlay = { kind: "peek", second: false };
    // In the last hour before wake time, the look ends by saying how to end the night.
    overlayTimer.start(PEEK_MS, () => {
      if (second && overlay !== null && overlay.kind === "peek") show({ kind: "peek", second: true }, PEEK_MS);
      else endOverlay();
    });
    app.draw();
  };

  /** First contact of Start or OK: a wake-up, or OK carrying out the wheel's choice. */
  const down = (key: "start" | "ok"): void => {
    if (overlay !== null && overlay.kind === "leave") overlay = null;
    if (key === "ok" && overlay !== null && overlay.kind === "logged" && overlay.window.choice >= 0) {
      // OK carries out the wheel's choice: Undo, or a name (which only closes the words sooner).
      const window = overlay.window;
      app.input.finish();
      if (onUndo(window, app.config().tags.length)) undo(window.wake);
      else endOverlay();
      return;
    }
    // A press whose hold means something else waits for its end: the hold's bar shows at once, nothing is logged yet.
    if (key === "ok" ? bedOpen(night, nowSeconds()) : morning()) {
      pending = key;
      app.draw();
      return;
    }
    created = tap();
  };

  /** A press that waited, let go before its hold: a wake-up, as a press at once would have logged. */
  const tapNow = (): void => {
    pending = null;
    if (tap() !== null) app.player.play("tap");
  };

  /** A hold that waited, let go before its end: nothing is logged, and how long to hold. */
  const holdLonger = (key: "start" | "ok"): void => {
    pending = null;
    show({ kind: "card", title: "Not logged", text: key === "start" ? "{Hold Start} longer" : "{Hold OK} longer" }, NOTE_MS);
  };

  /** A press let go before its hold was done. */
  const up = (key: "start" | "ok", held: boolean): void => {
    const wake = created;
    created = null;
    if (wake !== null) {
      if (held && key === "start" && morning()) {
        // Near wake time, a Start hold let go early was reaching for good morning, not a new wake-up.
        forget(wake);
        app.save();
        show({ kind: "card", title: "Not logged", text: "{Hold Start} longer" }, NOTE_MS);
        return;
      }
      // The click (when switched on) comes when the press is let go: a press held into good morning gets none.
      app.player.play("tap");
    }
    if (held) app.draw();
  };

  return {
    night,
    frame(): Element[] {
      const v = view();
      return [...nightFront(v), ...nightBack(v)];
    },
    handle(intent: Intent): void {
      awake = true;
      switch (intent.kind) {
        case "back":
          if (overlay !== null && overlay.kind === "leave") events.leave();
          else show({ kind: "leave" }, LEAVE_MS);
          return;
        case "turn":
          if (overlay !== null && overlay.kind === "leave") {
            endOverlay();
            awake = true;
          }
          turn(intent.delta);
          return;
        case "down":
          down(intent.key);
          return;
        case "holding":
          app.draw();
          return;
        case "held": {
          pending = null;
          // The hold was not a wake-up: the one its press logged (if it did not wait) goes.
          const wake = created;
          created = null;
          if (wake !== null) forget(wake);
          if (intent.key === "start") goodMorning();
          else sayBackInBed();
          return;
        }
        case "up":
          if (pending === intent.key) {
            if (intent.held) holdLonger(intent.key);
            else tapNow();
            return;
          }
          up(intent.key, intent.held);
          return;
        case "short":
          if (pending === intent.key) tapNow();
          return;
      }
    },
    greet(resumed: boolean): void {
      if (resumed) show({ kind: "card", title: "Still logging", text: `${night.wakes.length} so far` }, CARD_MS);
      else show({ kind: "card", ...GOODNIGHT }, CARD_MS);
    },
    tick(): boolean {
      const now = nowSeconds();
      const noon = noonOf(night.evening, offsetNow());
      if (now >= noon) {
        closeUnseen(night, noon, offsetNow(), false);
        app.save();
        return true;
      }
      if (now - night.alive >= HEARTBEAT_S) app.save();
      return false;
    },
    farewell(): void {
      if (morning()) sayGoodMorning(night, nowSeconds(), offsetNow());
      app.save();
    },
    stop(): void {
      overlayTimer.cancel();
      rippleTimer.cancel();
      saveTimer.cancel();
    },
  };
}

/** How long, at most, until the night needs the app again: the half-hourly note or noon. */
export function nightWaitMs(night: Night): number {
  const now = nowSeconds();
  return Math.min((noonOf(night.evening, offsetNow()) - now) * 1000 + 500, (night.alive + HEARTBEAT_S - now) * 1000 + 500);
}
