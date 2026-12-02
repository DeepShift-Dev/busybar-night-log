// The parts every display is drawn with: the colours, the front display's layout, and the elements (texts, scrolling
// texts, rectangles, animations, lines of words that name a control, the night line as one picture).
//
// Words that name a control are written with braces, "{Start}: log": the name is drawn in button blue (buttons.ts),
// dimmed at night to the light of the words around it.
import { buttonLine, namesControl, type ButtonColors, type LineAlign } from "./buttons.ts";
import { linePicture, placer, type LineView, type LinePalette } from "./linepicture.ts";
import type { Element } from "./screen.ts";

export type Display = "front" | "back";
export type Font = "small" | "normal";
export type Align = "top_left" | "top_mid" | "top_right" | "bottom_left" | "bottom_mid" | "bottom_right";

export const WHITE = "#FFFFFFFF";
export const SOFT = "#FFFFFFB0";
export const DIM = "#FFFFFF60";
export const GREEN = "#50E080FF";
export const AMBER = "#FFB020FF";
export const MOON = "#A8B4FFFF";
/** The longest stretch, wherever it is drawn. */
export const GOLD = "#FFD060FF";
export const BLACK = "#000000FF";

/** A wake-up's colour by its tag: none, then the five reasons in order. */
export const TAG_COLORS: readonly string[] = [AMBER, "#60B0FFFF", "#FF80C0FF", "#40E0D0FF", "#C090FFFF", "#B8B8B8FF"];

/** The colours of the night: deep red, dim enough not to light a dark room, with clear steps between the parts. */
export const NIGHT_LINE: LinePalette = {
  track: "#240600FF",
  elapsed: "#681800FF",
  now: "#C03810FF",
  tick: "#B06800FF",
  awake: "#603400FF",
  best: GOLD,
  tags: null,
};
/** The night's words, in the same red. */
export const NIGHT_TEXT = "#902808FF";
export const NIGHT_SOFT = "#581404FF";
/**
 * The tip pictures at night take the words' colours, never brighter than the title: what is lit by day takes the
 * title's red, the body the dimmer red under it. A held button keeps its amber, dimmed by the factor that takes the
 * day's amber title to the night's red one (by the light they give off), so it gives off no more than the title.
 */
export const NIGHT_BUTTONS: ButtonColors = { body: NIGHT_SOFT.slice(0, 7), lit: NIGHT_TEXT.slice(0, 7), held: "#694606" };
/** The night's brightest words, for the test that keeps the pictures no brighter. */
export const NIGHT_WORDS = NIGHT_TEXT.slice(0, 7);
/**
 * A control's name at night: button blue, scaled (by the light it gives off) to the words of its line, never brighter
 * than them: #66CCFF beside the night's red title, and dimmer still beside its softer red.
 */
export const NIGHT_BLUE = "#255268FF";
export const NIGHT_BLUE_SOFT = "#122F3EFF";

/** The day's line: a calm blue track, wake-ups in their tag's colour. */
export const DAY_LINE: LinePalette = { track: "#384060FF", elapsed: "#384060FF", now: WHITE, tick: AMBER, awake: "#805810FF", best: GOLD, tags: TAG_COLORS };

// The front display: 72x16 with a 1 px margin all round. Texts sit on two rows; the night line runs along the bottom,
// its hour marks on the last row but one.
export const WIDTH = 72;
export const LEFT = 1;
export const RIGHT = WIDTH - 2;
export const TOP_Y = -1;
export const BOTTOM_Y = 17;
/** Where text starts beside a 12x14 icon. */
export const BESIDE_ICON = 15;
export const NIGHT_LINE_Y = 13;
export const DAY_LINE_Y = 13;
/** The thin bar a hold fills, under the words at night and under the title by day. */
export const NIGHT_HOLD_Y = 9;
export const DAY_HOLD_Y = 12;

/** Greys of the back display: its rule and empty marks, the chart's average line, its bars, and its zero bars. */
export const RULE_GREY = "#404040FF";
export const AVERAGE_GREY = "#505050FF";
export const BAR_GREY = "#909090FF";
export const ZERO_GREY = "#606060FF";

export function text(id: string, value: string, font: Font, color: string, x: number, y: number, align: Align = "top_left", display: Display = "front"): Element {
  return { id, type: "text", text: value, font, color, x, y, align, display };
}

/** How fast a text too long for its room scrolls (pixels a minute), and how long it waits before it starts. */
export const SCROLL_RATE = 900;
export const SCROLL_DELAY_MS = 1200;
/** After a scroll has run its course, the wait before it runs again. */
export const SCROLL_REPEAT_MS = 1800;

/** A text that may be longer than its room: the BUSY Bar scrolls it by itself when it is. */
export function scroller(id: string, value: string, font: Font, color: string, x: number, y: number, align: Align, room: number): Element {
  return {
    id,
    type: "text",
    text: value,
    font,
    color,
    x,
    y,
    align,
    width: room,
    scroll_rate: SCROLL_RATE,
    scroll_start_delay: SCROLL_DELAY_MS,
    scroll_repeat_delay: SCROLL_REPEAT_MS,
  };
}

export function rect(id: string, x: number, y: number, width: number, height: number, color: string, display: Display = "front", z = 0): Element {
  return {
    id,
    type: "rectangle",
    x,
    y,
    width: Math.max(1, width),
    height,
    fill: "solid",
    fill_colors: [color],
    border_width: 0,
    align: "top_left",
    display,
    z_index: z,
  };
}

export function anim(id: string, name: string, x: number, y: number, loop: boolean, z = 0): Element {
  return { id, type: "animation", path: `animations/${name}.anim`, loop, section: "default", x, y, align: "top_left", z_index: z };
}

/**
 * A line of small words that may name a control: the name in `blue`, the rest in `color`, side by side. A line that
 * names none is one text, which scrolls by itself if it is longer than `room` (the lines that name a control fit,
 * as the tests check).
 */
export function wordsLine(id: string, value: string, color: string, blue: string, x: number, y: number, align: LineAlign, room: number): Element[] {
  if (namesControl(value)) return buttonLine(id, value, color, blue, x, y, align);
  // The scrolling box keeps its words at its left: a line aligned right is one plain text (such lines are short).
  if (align === "top_right" || align === "bottom_right") return [text(id, value, "small", color, x, y, align)];
  return [scroller(id, value, "small", color, x, y, align, room)];
}

/** A line at night: in the red of the words, a control's name in the blue dimmed to match them. */
export function nightWords(id: string, value: string, color: string, x: number, y: number, align: LineAlign, room = RIGHT): Element[] {
  return wordsLine(id, value, color, color === NIGHT_TEXT ? NIGHT_BLUE : NIGHT_BLUE_SOFT, x, y, align, room);
}

/**
 * One black pixel on each display, in every frame. A display the app has drawn nothing on shows the BUSY Bar's own
 * bright "Loading..." screen: at night, with "Nothing" chosen, that would light the room.
 */
export const KEEP_DARK: readonly Element[] = [rect("kf", 0, 0, 1, 1, BLACK), rect("kb", 0, 0, 1, 1, BLACK, "back")];

/** The line from x0 to x1 with its track on row y, as one picture (see linepicture.ts for why). */
export function lineElement(id: string, view: LineView, x0: number, x1: number, y: number, palette: LinePalette, display: Display, tall: number): Element {
  const picture = linePicture(view, x1 - x0 + 1, tall, palette);
  return { id, type: "xpmbitmap", data: picture.data, x: x0, y: y - picture.trackRow, align: "top_left", display };
}

/** Where on the front display's night line a moment falls. */
export function frontX(view: LineView, t: number): number {
  return placer(view, LEFT, RIGHT)(t);
}

/** Two dim lines of words, nothing else: the night's cards, and a tip that teaches no control. */
export function nightCardFront(title: string, value: string): Element[] {
  return [...nightWords("ntitle", title, NIGHT_TEXT, LEFT, TOP_Y, "top_left"), ...nightWords("ntext", value, NIGHT_SOFT, LEFT, BOTTOM_Y, "bottom_left")];
}
