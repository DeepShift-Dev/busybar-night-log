// The day: the night just gone, replaying on its line, then its pages cycling by themselves (the count, the times,
// the longest stretch, in bed, the time awake, what woke you, the colours' key, the two weeks), round and round until
// Start/Pause stops them; the wheel moves one page a turn either way, and the cycling goes on from there. The back
// display holds the whole report of the night shown. Hold OK picks a night by its date: the wheel goes through the
// nights saved (the back display shows each one's report), Start/Pause or OK opens it, Back keeps the night shown;
// on an earlier night Back comes back to last night. A hold of Start begins the night. Every control shows something:
// a hold fills a bar, a hold let go early says how long to hold, and the wheel going past an end gives a low note when
// sounds are on. The pages themselves are pages.ts's.
import type { App } from "./app.ts";
import { nowSeconds } from "./clock.ts";
import type { Intent } from "./input.ts";
import { countText, cyclePage, cyclePageMs, dayModel, type DayModel } from "./pages.ts";
import type { Element } from "./screen.ts";
import { createTimer } from "./timer.ts";
import { dayBack } from "./back.ts";
import { AMBER, MOON } from "./draw.ts";
import { HOLD_TIP, LOOK_TIP, PAUSE_TIP, pickTip, tipFront, type Tip } from "./tips.ts";
import { cardFront, holdFront, pageFront, pageReadMs, type Card } from "./views.ts";
import { offsetNow } from "./zone.ts";

const CARD_MS = 3000;
const MORNING_CARD_MS = 1500;
/** The night replayed on its line: how long, and how often a frame (small changes: a dozen a second is easy). */
const REPLAY_MS = 2200;
const REPLAY_STEP_MS = 80;
/** After the replay, the first page rests this long before the pages cycle (each for cyclePageMs, pages.ts). */
const CYCLE_REST_MS = 2500;
/** The night picker left alone this long puts itself away, and the pages go on. */
const PICK_IDLE_MS = 30000;

export interface DayMode {
  /** Both displays; `hint` in place of the page while a first-launch tip shows. */
  frame(hint: Tip | null): Element[];
  /** A control used in the day. */
  handle(intent: Intent): void;
  /** The first page, with the night replaying on its line. */
  replay(): void;
  /** Good morning: the sun comes up, then the night replays. */
  morning(count: number): void;
  /** A card that says why nothing happened ("Clock not set"). */
  notice(card: Card): void;
  /** Back to last night's first page, cycling, for the next time the day shows. */
  reset(): void;
  stop(): void;
}

export function createDayMode(app: App, events: { beginNight(): void; leave(): void }): DayMode {
  let pageIndex = 0;
  /** How many nights back from the newest the pages are (Hold OK steps back, Back comes home). */
  let back = 0;
  /** Start/Pause stopped the pages cycling. */
  let paused = false;
  /** While a night is picked by its date: the choice the wheel stands on (pages.ts's `choices`); null otherwise. */
  let picking: number | null = null;
  /** A card or a tip in place of the page for a few seconds, as drawn. */
  let card: Element[] | null = null;
  /** When the replay began (ms since 1970); 0 when none runs. */
  let replayAt = 0;
  /** The pages, worked out once per change of the log, the settings or the night shown, and once a minute. */
  let kept: { key: string; pages: DayModel } | null = null;
  /** The back display's elements for the page showing: the same objects while the front replays the night. */
  let backKept: { key: string; elements: Element[] } | null = null;
  const cardTimer = createTimer();
  const replayTimer = createTimer();
  const cycleTimer = createTimer();
  const pickTimer = createTimer();

  const pages = (): { key: string; pages: DayModel } => {
    const key = `${app.version()}|${Math.floor(Date.now() / 60000)}|${back}`;
    if (kept === null || kept.key !== key) kept = { key, pages: dayModel(app.nights, app.config(), nowSeconds(), offsetNow(), back) };
    return kept;
  };

  const showCard = (next: Element[], ms: number, then: () => void = app.draw): void => {
    card = next;
    cardTimer.start(ms, () => {
      card = null;
      then();
    });
  };

  const front = (model: DayModel, hint: Tip | null): Element[] => {
    const hold = app.input.hold;
    if (hold !== null && hold.key === "start") return holdFront(hold.progress);
    if (hold !== null && hold.key === "ok" && model.nights > 1) return holdFront(hold.progress, "Pick night");
    if (hint !== null) return tipFront(hint);
    if (picking !== null) {
      const choice = model.choices[picking];
      if (choice !== undefined) return tipFront(pickTip(choice.title, choice.text));
    }
    if (card !== null) return card;
    const page = model.items[pageIndex].page;
    if (page.kind !== "hero" || replayAt === 0) return pageFront(page);
    // The replay: the line sweeps from its start to its end, slowing as it arrives.
    const progress = Math.min(1, (Date.now() - replayAt) / REPLAY_MS);
    const eased = 1 - (1 - progress) * (1 - progress);
    const { start, end } = page.line;
    const reveal = progress >= 1 ? 0 : Math.max(start + 1, start + (end - start) * eased);
    return pageFront({ ...page, line: { ...page.line, reveal } });
  };

  /** The page showing stays its time, then the next comes in; nothing moves while paused or with one page. */
  const schedule = (): void => {
    cycleTimer.cancel();
    const items = pages().pages.items;
    if (!paused && items.length > 1) cycleTimer.start(cyclePageMs(pageReadMs(items[pageIndex].page)), advance);
  };

  /** The next page, round to the first after the last. */
  const advance = (): void => {
    pageIndex = cyclePage(pageIndex, 1, pages().pages.items.length).index;
    schedule();
    app.draw();
  };

  /** A control takes over: the replay and the cycling stop where they are (schedule() starts the cycling again). */
  const stopMoving = (): void => {
    replayAt = 0;
    replayTimer.cancel();
    cycleTimer.cancel();
  };

  const endCard = (): void => {
    cardTimer.cancel();
    card = null;
  };

  /** OK, pressed: the night shown replays from its first page, and the cycling starts again. Before the first night, how to begin. */
  const ok = (): void => {
    app.input.finish();
    endCard();
    if (pages().pages.items[0].page.kind === "hero") {
      paused = false;
      day.replay();
      return;
    }
    showCard(tipFront(HOLD_TIP), CARD_MS);
    app.draw();
  };

  /** Goes to the night `steps` back from the newest: it replays on its line, and its pages cycle. */
  const goTo = (steps: number): void => {
    stopMoving();
    endCard();
    back = steps;
    paused = false;
    day.replay();
  };

  /** Hold OK: the night picker, on the night before the one shown (on the oldest, the oldest). */
  const openPicker = (nights: number): void => {
    stopMoving();
    endCard();
    picking = Math.max(0, nights - 2 - back);
    pickTimer.start(PICK_IDLE_MS, closePicker);
    app.draw();
  };

  /** Back, or the picker left alone: the night shown stays, and its pages go on. */
  const closePicker = (): void => {
    picking = null;
    pickTimer.cancel();
    resume();
  };

  /** A control while the picker shows: the wheel moves through the nights (no further than the ends), a press opens one. */
  const pickHandle = (intent: Intent, at: number): void => {
    const count = pages().pages.nights;
    switch (intent.kind) {
      case "turn": {
        const next = Math.max(0, Math.min(count - 1, at + intent.delta));
        if (at + intent.delta !== next) app.player.play("edge");
        picking = next;
        pickTimer.start(PICK_IDLE_MS, closePicker);
        app.draw();
        return;
      }
      case "down":
        // Opened on first contact; the rest of the press counts for nothing.
        app.input.finish();
        picking = null;
        pickTimer.cancel();
        goTo(count - 1 - at);
        return;
      case "back":
        closePicker();
        return;
      default:
        return;
    }
  };

  /** Start/Pause: the cycling stops on the page showing (a card says so), or goes on at once with the next page. */
  const pause = (): void => {
    app.input.finish();
    endCard();
    if (pages().pages.items[0].page.kind !== "hero") {
      showCard(tipFront(HOLD_TIP), CARD_MS);
      app.draw();
      return;
    }
    if (paused) {
      paused = false;
      replayAt = 0;
      replayTimer.cancel();
      advance();
      return;
    }
    paused = true;
    stopMoving();
    showCard(tipFront(PAUSE_TIP), MORNING_CARD_MS);
    app.draw();
  };

  const step = (): void => {
    if (replayAt === 0) return;
    if (Date.now() - replayAt >= REPLAY_MS) {
      replayAt = 0;
      // The replay has ended: after a rest on the first page, the pages cycle.
      if (!paused) cycleTimer.start(CYCLE_REST_MS, advance);
    } else replayTimer.start(REPLAY_STEP_MS, step);
    app.draw();
  };

  const day: DayMode = {
    frame(hint: Tip | null): Element[] {
      const { key, pages: model } = pages();
      pageIndex = Math.min(pageIndex, model.items.length - 1);
      const backKey = `${key}|${pageIndex}|${paused}|${picking}`;
      if (backKept === null || backKept.key !== backKey) {
        backKept = { key: backKey, elements: dayBack(picking !== null ? model.pickBack(picking) : model.backFor(pageIndex, paused)) };
      }
      return [...front(model, hint), ...backKept.elements];
    },
    handle(intent: Intent): void {
      if (picking !== null) {
        pickHandle(intent, picking);
        return;
      }
      switch (intent.kind) {
        case "back":
          // On an earlier night, Back comes home to last night first.
          if (back > 0) goTo(0);
          else events.leave();
          return;
        case "turn": {
          // One page a turn, round past either end; the cycling, unless paused, goes on from the page turned to.
          stopMoving();
          endCard();
          const turned = cyclePage(pageIndex, intent.delta, pages().pages.items.length);
          if (turned.wrapped) app.player.play("edge");
          pageIndex = turned.index;
          schedule();
          app.draw();
          return;
        }
        case "short":
          if (intent.key === "ok") ok();
          else pause();
          return;
        case "holding":
          // A hold on its way: the page stays still under its bar.
          stopMoving();
          app.draw();
          return;
        case "held":
          if (intent.key === "start") {
            stopMoving();
            events.beginNight();
            return;
          }
          {
            const { nights } = pages().pages;
            if (nights > 1) openPicker(nights);
            else if (nights === 1) showCard(cardFront({ icon: "moon", title: "Only one", text: "night so far", color: MOON }), CARD_MS, resume);
            // Before the first night, a whole hold of OK does what a press does: says how to begin the night.
            else ok();
            app.draw();
          }
          return;
        case "up":
          // A hold let go before its end: say how long to hold, then the pages go on.
          if (intent.held) {
            const nights = pages().pages.nights;
            if (intent.key === "start") showCard(tipFront(HOLD_TIP), CARD_MS, resume);
            else if (nights > 1) showCard(tipFront(LOOK_TIP), CARD_MS, resume);
            // With no earlier night to step to, OK held a little long does what a press does.
            else ok();
            app.draw();
          }
          return;
        case "down":
          return;
      }
    },
    replay(): void {
      cycleTimer.cancel();
      pageIndex = 0;
      replayAt = Date.now();
      step();
    },
    morning(count: number): void {
      back = 0;
      paused = false;
      showCard(cardFront({ icon: "sun", title: "Morning", text: countText(count), color: AMBER }), MORNING_CARD_MS, day.replay);
      app.draw();
    },
    notice(next: Card): void {
      showCard(cardFront(next), CARD_MS);
      app.draw();
    },
    reset(): void {
      pageIndex = 0;
      back = 0;
      paused = false;
      picking = null;
      pickTimer.cancel();
      stopMoving();
      endCard();
    },
    stop(): void {
      stopMoving();
      cardTimer.cancel();
      pickTimer.cancel();
    },
  };

  /** After a card that interrupted the pages: draw, and the cycling goes on. */
  function resume(): void {
    schedule();
    app.draw();
  }

  return day;
}
