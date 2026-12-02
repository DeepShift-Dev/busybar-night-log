// The first-launch tips: short cards, one control and what it does. They follow each other by themselves, and a
// control moves on to the next card at once and does nothing else, so a sleepy press at night never logs a wake-up by
// surprise and no card is skipped by accident. A turn of the wheel counts once: one turn sends several steps. Back puts
// the cards away and the app stays open. The caller marks them seen when they end (the last card has gone, or Back),
// so an app closed halfway shows them again next time.
import { createTimer } from "./timer.ts";
import { HINT_CARDS, type Tip } from "./tips.ts";

/** How long each card stays when no control moves it on. */
export const CARD_MS = 2600;
/** A turn this soon after a card came up does not move it on: the rest of one turn must not skip the next card. */
export const TURN_GUARD_MS = 600;

export interface Hints {
  /** The card showing; null when none is. */
  readonly card: Tip | null;
  /** Shows the cards from the first. */
  start(): void;
  /** A control used while a card shows: the next card, or the end after the last. A turn too soon counts for nothing. */
  step(turn: boolean): void;
  /** Puts the cards away at once (Back). */
  end(): void;
  /** Stops the timer, leaving the app. */
  stop(): void;
}

/** `onChange` draws the next card; `onEnd` runs when the cards have ended, after the last or by Back. */
export function createHints(onChange: () => void, onEnd: () => void, now: () => number = Date.now): Hints {
  let index = -1;
  let shownAt = 0;
  const timer = createTimer();

  const end = (): void => {
    if (index < 0) return;
    index = -1;
    timer.cancel();
    onEnd();
  };

  const next = (): void => {
    if (index + 1 >= HINT_CARDS.length) {
      end();
      return;
    }
    index += 1;
    shownAt = now();
    timer.start(CARD_MS, next);
    onChange();
  };

  return {
    get card() {
      return index >= 0 ? HINT_CARDS[index] : null;
    },
    start(): void {
      index = -1;
      next();
    },
    step(turn: boolean): void {
      if (index < 0) return;
      if (turn && now() - shownAt < TURN_GUARD_MS) return;
      next();
    },
    end,
    stop(): void {
      timer.cancel();
    },
  };
}
