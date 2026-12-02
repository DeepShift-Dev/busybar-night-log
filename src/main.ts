// Night Log: press when you wake in the night; see in the morning how many times, and when.
//
//   The night    Start or OK: a wake-up, logged on first contact and saved at once (a second press within 2 minutes
//                is the same one). Turn the wheel within 8 s of a press: who woke you, then Undo, which OK carries
//                out. Turn at any other time: a dim look at the time and the count. Hold OK 1.5 s: back in bed.
//                Hold Start 2 s: good morning. Back: a card, and Back again leaves (a closed app logs nothing).
//   The day      The night just gone replays on its line, then its pages cycle until Start/Pause stops them (and
//                starts them again); the wheel moves one page either way, round. OK replays it. The back display
//                holds the whole report of the night shown. Hold OK 1.5 s: pick a night by its date (the wheel, then
//                Start/Pause or OK); Back comes back to last night. Hold Start 2 s: begin the night now. Back: leave.
//   The tips     On the first launch, or every launch with Show tips on Always: each control moves on one card and
//                does nothing else; Back puts them away and stays.
//
// This file only wires the parts together: the night (night.ts), the day (morning.ts), the first-launch cards
// (hints.ts), the controls (input.ts), the log and its rules (nights.ts, store.ts), and when the app wakes: a
// minute of the night line, the half-hourly note that it is still running, noon, and the start of the next night.
import { device } from "@shared/device";
import type { App } from "./app.ts";
import manifest from "./appmeta/manifest.json";
import { clockIsSet, eveningOf, nowSeconds } from "./clock.ts";
import { DEFAULTS, loadConfig, sameConfig, type Config } from "./config.ts";
import { createHints } from "./hints.ts";
import { createInput } from "./input.ts";
import { createLight } from "./light.ts";
import { createDayMode } from "./morning.ts";
import { createNightMode, nightWaitMs, type NightMode } from "./night.ts";
import { beginNight, inWindow, nightOf, nightOpensAt, onOpening, seen, tidyNights } from "./nights.ts";
import { createScreen } from "./screen.ts";
import { createPlayer } from "./sound.ts";
import { hintSeen, loadNights, markHintSeen, saveNights } from "./store.ts";
import { createTimer } from "./timer.ts";
import { AMBER, KEEP_DARK } from "./draw.ts";
import { nightTipFront } from "./tips.ts";
import { offsetNow, readOffset } from "./zone.ts";

const APP = manifest.id;

/** How often the settings are read again, so a change made in the bar's web page shows within 5 s. */
const SETTINGS_MS = 4000;
/** The longest the app sleeps between looks at the clock. */
const LONGEST_WAIT_MS = 10 * 60 * 1000;
/** The clock and the night line move with the minutes: the next look comes just past the minute's turn. */
const MINUTE_MS = 60 * 1000;
const PAST_MINUTE_MS = 50;
/** Leaving waits at most this long for the bar's brightness to be put back. */
const EXIT_WAIT_MS = 2000;

function main(): void {
  const report = (err: unknown): void => console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);

  const screen = createScreen(APP, device, report);
  const light = createLight(report);
  const nights = tidyNights(loadNights(), nowSeconds(), offsetNow());
  const input = createInput(() => draw());
  const tick = createTimer();
  const settingsTimer = createTimer();
  const exitTimer = createTimer();
  let config: Config = DEFAULTS;
  const player = createPlayer(APP, () => config.sound, report);
  /** The night that runs; null in the day. */
  let night: NightMode | null = null;
  let version = 0;
  /** Whether the night that began under the tips already had wake-ups: it greets with "Still logging" after them. */
  let resumedUnderTips = false;
  let ready = false;
  let stopped = false;

  const app: App = {
    nights,
    input,
    player,
    report,
    config: () => config,
    save(): void {
      try {
        if (night !== null) seen(night.night, nowSeconds(), offsetNow());
        saveNights(nights);
      } catch (err) {
        report(err);
      }
      version += 1;
    },
    version: () => version,
    draw: () => draw(),
  };

  /** The tips have ended, after the last card or by Back: they count as seen, and the app carries on. */
  function tipsEnded(): void {
    if (!hintSeen()) {
      try {
        markHintSeen();
      } catch (err) {
        report(err);
      }
    }
    if (night !== null) night.greet(resumedUnderTips);
    else day.replay();
  }

  const hints = createHints(() => draw(), tipsEnded);
  const day = createDayMode(app, { beginNight: () => startNight(true), leave: () => leave() });

  function draw(): void {
    if (!ready || stopped) return;
    const card = hints.card;
    if (night !== null) screen.show([...(card !== null ? nightTipFront(card) : night.frame()), ...KEEP_DARK]);
    else screen.show([...day.frame(card), ...KEEP_DARK]);
  }

  // ------------------------------------------------------------ nights beginning and ending

  /** Begins the night of this evening, or takes up the one already there. */
  function startNight(byPerson: boolean, greet = true): void {
    const now = nowSeconds();
    if (!clockIsSet(now)) {
      day.notice({ icon: "moon", title: "Clock not set", text: "Try again soon", color: AMBER });
      return;
    }
    const begun = beginNight(nights, config, now, offsetNow(), byPerson);
    resumedUnderTips = begun.resumed;
    day.reset();
    night = createNightMode(app, begun.night, byPerson, { morning: goodMorning, leave: () => leave() });
    app.save();
    if (config.dim) light.dim();
    else void light.restore();
    if (greet) night.greet(begun.resumed);
    schedule();
  }

  function toDay(): void {
    night?.stop();
    night = null;
    day.reset();
    void light.restore();
    schedule();
  }

  function goodMorning(count: number): void {
    toDay();
    player.play("morning");
    day.morning(count);
  }

  /** Left open in the day, the app begins the night by itself from two hours before bedtime. */
  function nightMayBegin(): boolean {
    const now = nowSeconds();
    const offset = offsetNow();
    return inWindow(now, offset, config) && nightOf(nights, eveningOf(now, offset)) === null;
  }

  // ------------------------------------------------------------ time passing

  function schedule(): void {
    tick.cancel();
    if (stopped || !ready) return;
    let wait = LONGEST_WAIT_MS;
    if (night !== null) {
      // The clock and the line move with the minutes.
      wait = Math.min(wait, nightWaitMs(night.night), MINUTE_MS - (Date.now() % MINUTE_MS) + PAST_MINUTE_MS);
    } else {
      const opens = nightOpensAt(nights, config, nowSeconds(), offsetNow());
      if (opens !== null) wait = Math.min(wait, (opens - nowSeconds()) * 1000 + 500);
    }
    // The bar's offset is read first, so a clock change during the night is followed.
    tick.start(Math.max(1000, wait), () => void readOffset().then(onTick));
  }

  function onTick(): void {
    if (stopped) return;
    if (night !== null) {
      if (night.tick()) toDay();
    } else if (!input.busy && hints.card === null && nightMayBegin()) {
      startNight(false);
    }
    draw();
    schedule();
  }

  function readSettings(): void {
    settingsTimer.start(SETTINGS_MS, () => {
      void loadConfig()
        .then((loaded) => {
          if (stopped || loaded === null || sameConfig(loaded, config)) return;
          config = loaded;
          version += 1;
          if (night !== null) {
            if (config.dim) light.dim();
            else void light.restore();
          }
          schedule();
          draw();
        })
        .catch(report)
        .then(() => {
          if (!stopped) readSettings();
        });
    });
  }

  // ------------------------------------------------------------ leaving

  function leave(): void {
    night?.farewell();
    stopped = true;
    tick.cancel();
    settingsTimer.cancel();
    night?.stop();
    day.stop();
    hints.stop();
    input.finish();
    player.stop();
    screen.close();
    // The last handle goes once the bar's brightness is back, or after a short wait if the bar does not answer.
    let gone = false;
    const exit = (): void => {
      if (gone) return;
      gone = true;
      exitTimer.start(0, unbind);
    };
    exitTimer.start(EXIT_WAIT_MS, exit);
    void light.restore().then(exit, exit);
  }

  // ------------------------------------------------------------ the controls

  const unbind = listen("input", (event) => {
    if (stopped || !ready) return;
    // Firmware 1.3.1 clears the app's elements on a short Back: start from a clean display.
    if (event.key === "back" && event.action === "short") screen.reset();
    const intent = input.decode(event);
    if (intent === null) return;
    if (hints.card !== null) {
      // A control only moves the tips on: at night it must not log a wake-up by surprise. The rest of a press
      // (its "short", a hold) counts for nothing. Back puts the tips away and stays.
      if (intent.kind === "down") {
        input.finish();
        hints.step(false);
      } else if (intent.kind === "turn") hints.step(true);
      else if (intent.kind === "back") hints.end();
      return;
    }
    if (night !== null) night.handle(intent);
    else day.handle(intent);
  });

  // ------------------------------------------------------------ the start

  void (async () => {
    const loaded = await loadConfig();
    if (loaded !== null) config = loaded;
    await readOffset();
    const { begin, changed } = onOpening(nights, config, nowSeconds(), offsetNow());
    if (changed) app.save();
    ready = true;
    // The tips show on the first launch, or every launch with Show tips on Always (Once when the settings could not be
    // read). They are marked seen only when they end, so a launch closed halfway through shows them again.
    const tips = !hintSeen() || config.tips === "always";
    // The tips come first; the night greets, or the day's replay runs, when they end.
    if (begin) {
      startNight(true, !tips);
    } else {
      void light.restore();
      schedule();
      if (!tips) day.replay();
    }
    if (tips) hints.start();
    draw();
    readSettings();
  })().catch(report);
}

main();
