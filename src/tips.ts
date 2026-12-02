// The tips: the first launch's cards (one control each, in the order of a night), and the day's cards that say how
// to hold or that the pages are paused. By day the button moves in the corner and its name is in blue; at night the
// picture stands still and everything takes the night's dim colours.
import { BUTTON_BLUE, buttonPicture, type Button } from "./buttons.ts";
import {
  AMBER,
  BESIDE_ICON,
  BOTTOM_Y,
  LEFT,
  MOON,
  NIGHT_BUTTONS,
  NIGHT_SOFT,
  NIGHT_TEXT,
  RIGHT,
  SOFT,
  TOP_Y,
  WHITE,
  anim,
  nightCardFront,
  nightWords,
  wordsLine,
} from "./draw.ts";
import type { Element } from "./screen.ts";

/** The buttons the tips teach, and the animation that shows each by day (make_art.py). */
const TIP_ANIMATIONS = { start: "press", turn: "wheel", hold: "holdok", holdStart: "hold" } as const satisfies Partial<Record<Button, string>>;
export type TipButton = keyof typeof TIP_ANIMATIONS;

/**
 * A tip: the button it teaches (null for a card that teaches none, which shows `icon` by day, the moon if none), two
 * lines (a control's name in braces), and the title's colour by day.
 */
export interface Tip {
  readonly button: TipButton | null;
  readonly icon?: string;
  readonly title: string;
  readonly text: string;
  readonly color: string;
}

/** The words' column beside the picture: from x 15 to x 70, the right margin kept. */
export const TIP_ROOM = RIGHT - BESIDE_ICON + 1;

/**
 * A tip by day: the button in the corner, moving to show what it does over the shared still picture, and two small
 * lines beside it, a control's name in blue. A tip that teaches no control keeps its own picture in that corner.
 */
export function tipFront(tip: Tip): Element[] {
  return [
    anim("cicon", tip.button !== null ? TIP_ANIMATIONS[tip.button] : (tip.icon ?? "moon"), LEFT, 1, true),
    ...wordsLine("ctitle", tip.title, tip.color, BUTTON_BLUE, BESIDE_ICON, TOP_Y, "top_left", TIP_ROOM),
    ...wordsLine("ctext", tip.text, SOFT, BUTTON_BLUE, BESIDE_ICON, BOTTOM_Y, "bottom_left", TIP_ROOM),
  ];
}

/** A tip at night: the button's still picture and the words, all in the night's dim colours. */
export function nightTipFront(tip: Tip): Element[] {
  if (tip.button === null) return nightCardFront(tip.title, tip.text);
  return [
    buttonPicture(tip.button, "nbtn", NIGHT_BUTTONS),
    ...nightWords("ntitle", tip.title, NIGHT_TEXT, BESIDE_ICON, TOP_Y, "top_left", TIP_ROOM),
    ...nightWords("ntext", tip.text, NIGHT_SOFT, BESIDE_ICON, BOTTOM_Y, "bottom_left", TIP_ROOM),
  ];
}

/**
 * The first launch's tips, in the order of a night: one control and what it does, then what the line shows, then to
 * leave the app open. Shown dim at night.
 */
export const HINT_CARDS: readonly Tip[] = [
  { button: "start", title: "Press {Start}", text: "Log a wake-up", color: AMBER },
  { button: "turn", title: "{Turn} after", text: "Why, or undo: {OK}", color: AMBER },
  { button: "hold", title: "{Hold OK}", text: "Back in bed", color: AMBER },
  { button: "holdStart", title: "{Hold Start}", text: "Good morning", color: AMBER },
  { button: null, icon: "line", title: "Line: your night", text: "Ticks: wake-ups", color: MOON },
  { button: null, title: "Leave open", text: "All night", color: MOON },
];

/** The day's tip when Start is let go too soon, or OK is pressed before the first night. */
export const HOLD_TIP: Tip = { button: "holdStart", title: "{Hold Start}", text: "Begin the night", color: MOON };
/** The day's card when Start stops the pages cycling. */
export const PAUSE_TIP: Tip = { button: "start", title: "Paused", text: "{Start}: go on", color: WHITE };
/** Among the day's pages when there is more than one night, and when an OK hold is let go too soon. */
export const LOOK_TIP: Tip = { button: "hold", title: "{Hold OK}", text: "Pick a night", color: MOON };

/** The night picker: the wheel turning in the corner, the night's date, and its count. */
export function pickTip(title: string, text: string): Tip {
  return { button: "turn", title, text, color: MOON };
}
