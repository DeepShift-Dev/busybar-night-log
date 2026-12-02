// The front display.
//
// At night, almost nothing: a thin line along the bottom runs from bedtime to wake time and fills as the night goes;
// each wake-up is a small tick on it, "now" a brighter one. All of it in deep, dim red, so it never lights the room.
// A faint "Start: log" waits at the top right ("Hold OK: in bed" for a while after a wake-up); other words appear
// only for a few seconds after a control is used.
//
// In the day: a night's pages, led by its count beside its line (which replays itself on good morning), and cards.
// The back display is back.ts's, the tips tips.ts's, the colours and the elements draw.ts's.
import { buttonLine, namesControl, partsLine, plain, BUTTON_BLUE, type Part } from "./buttons.ts";
import type { NightShow } from "./config.ts";
import type { LineView } from "./linepicture.ts";
import type { Element } from "./screen.ts";
import { tipFront, type Tip } from "./tips.ts";
import { normalAdvance, smallAdvance, smallWidth } from "./widths.ts";
import {
  AMBER,
  BESIDE_ICON,
  BOTTOM_Y,
  DAY_HOLD_Y,
  DAY_LINE,
  DAY_LINE_Y,
  DIM,
  GOLD,
  GREEN,
  LEFT,
  MOON,
  NIGHT_HOLD_Y,
  NIGHT_LINE,
  NIGHT_LINE_Y,
  NIGHT_SOFT,
  NIGHT_TEXT,
  RIGHT,
  SCROLL_DELAY_MS,
  SCROLL_RATE,
  SOFT,
  TOP_Y,
  WHITE,
  anim,
  lineElement,
  nightCardFront,
  nightWords,
  rect,
  scroller,
  text,
} from "./draw.ts";

export type { LineView } from "./linepicture.ts";

/** The control the night waits for, faint at the top right of the front display while nothing else is said. */
export const NIGHT_HINT = "{Start}: log";
/** The same for a while after a wake-up: how to say back in bed. */
export const NIGHT_REMIND = "{Hold OK}: in bed";

// ------------------------------------------------------------------ the night

export interface NightView {
  readonly show: NightShow;
  readonly line: LineView;
  readonly clock: string;
  /** Words on the top row for a few seconds after a control: left and right. */
  readonly top: { readonly left: string; readonly right: string } | null;
  /**
   * Words in place of the line just after a press: what to do next, or what the wheel stands on (`strong` when the
   * left words are the answer rather than a hint).
   */
  readonly bottom: { readonly left: string; readonly right: string; readonly strong: boolean } | null;
  /** The faint hint at the top right while nothing else is said: NIGHT_HINT, or NIGHT_REMIND after a wake-up. */
  readonly hint: string;
  /** A hold on its way: how far, 0 to 1. */
  readonly hold: number | null;
  /** The soft ripple at a new tick: where, and a number that changes for each one. */
  readonly ripple: { readonly x: number; readonly turn: number } | null;
  /** A card of two lines, in place of the line. */
  readonly card: { readonly title: string; readonly text: string } | null;
  /** The seconds after a press, while the wheel says who woke you. */
  readonly tagging: boolean;
}

/** The room between the clock and the faint hint on the top row. */
const HINT_GAP = 4;

/** Whether the clock and the faint hint share the top row: a long hint (after a wake-up) takes it alone if not. */
export function clockFits(clock: string, hint: string): boolean {
  return smallWidth(clock) + HINT_GAP + smallWidth(plain(hint)) <= RIGHT - LEFT + 1;
}

export function nightFront(view: NightView): Element[] {
  if (view.card !== null) return nightCardFront(view.card.title, view.card.text);
  const out: Element[] = [];
  // Just after a press the words say what to do next, in place of the line; first the line ripples at the new tick.
  const lineShown = view.bottom === null && (view.show !== "dark" || view.top !== null || view.hold !== null);
  if (lineShown) out.push(lineElement("lline", view.line, LEFT, RIGHT, NIGHT_LINE_Y, NIGHT_LINE, "front", 2));
  if (view.top !== null) {
    out.push(...nightWords("nleft", view.top.left, NIGHT_TEXT, LEFT, TOP_Y, "top_left"));
    if (view.top.right !== "") out.push(...nightWords("nright", view.top.right, NIGHT_SOFT, RIGHT, TOP_Y, "top_right"));
  } else if (view.show !== "dark" && view.hold === null) {
    if (view.show === "clock" && clockFits(view.clock, view.hint)) out.push(text("nclock", view.clock, "small", NIGHT_SOFT, LEFT, TOP_Y));
    out.push(...nightWords("nhint", view.hint, NIGHT_SOFT, RIGHT, TOP_Y, "top_right"));
  }
  if (view.bottom !== null) {
    out.push(...nightWords("nbleft", view.bottom.left, view.bottom.strong ? NIGHT_TEXT : NIGHT_SOFT, LEFT, BOTTOM_Y, "bottom_left"));
    if (view.bottom.right !== "") out.push(...nightWords("nbright", view.bottom.right, NIGHT_SOFT, RIGHT, BOTTOM_Y, "bottom_right"));
  }
  if (view.hold !== null) out.push(rect("nhold", LEFT, NIGHT_HOLD_Y, Math.round((RIGHT - LEFT) * view.hold) + 1, 1, NIGHT_LINE.now));
  if (view.ripple !== null && lineShown) out.push(anim(`rip${view.ripple.turn % 2}`, "ripple", view.ripple.x - 4, 6, false, 4));
  return out;
}

// ------------------------------------------------------------------ the day

/** A name and its count, drawn in its tick's colour. */
export interface Named {
  readonly text: string;
  readonly color: string;
}

export type Page =
  /** The first page: the count large beside the night's line, and the night's date ("Sun 29") at the top right. */
  | { readonly kind: "hero"; readonly count: number; readonly label: string; readonly line: LineView }
  | {
      readonly kind: "text";
      readonly icon: string | null;
      readonly label: string;
      readonly value: string;
      readonly color: string;
      /** The value in the small font, for two lines of facts. */
      readonly small: boolean;
      /** The night the page is about ("Sun 29"), small and dim at the top right; none on pages about the two weeks. */
      readonly date?: string;
    }
  | { readonly kind: "names"; readonly icon: string; readonly label: string; readonly names: readonly Named[]; readonly date?: string }
  /** What the colours on the line mean: two lines, each led by its colour's name drawn in that colour. */
  | { readonly kind: "key"; readonly lines: readonly (readonly Part[])[] }
  /** A tip among the pages, with its button's picture (Hold OK: pick a night). */
  | { readonly kind: "tip"; readonly tip: Tip };

/** Room between a page's label and its date. */
const DATE_GAP = 3;

/** The label's room on a page's top row: from `x` to the right edge, less the date and its gap. */
function labelRoom(x: number, date: string | undefined): number {
  return RIGHT - x + 1 - (date !== undefined ? smallWidth(date) + DATE_GAP : 0);
}

/** The page's date, dim at the top right. */
function dateLine(date: string | undefined): Element[] {
  return date !== undefined ? [text("pdate", date, "small", DIM, RIGHT, TOP_Y, "top_right")] : [];
}

export function textPage(icon: string | null, label: string, value: string, color = WHITE, small = false): Page {
  return { kind: "text", icon, label, value, color, small };
}

/** The big digits' width in pixels (extra_large: 7 for each digit, 4 for a one, a pixel between). */
function bigWidth(digits: string): number {
  let sum = 0;
  for (const digit of digits) sum += digit === "1" ? 5 : 8;
  return sum - 1;
}

function heroFront(page: Extract<Page, { kind: "hero" }>): Element[] {
  // While the night replays, the count climbs with the ticks.
  const until = page.line.reveal > 0 ? page.line.reveal : Infinity;
  const count = page.line.wakes.filter((wake) => wake.at <= until).length;
  const digits = String(count);
  // The line starts after the final count's digits, so it stays put while the count climbs.
  const x0 = LEFT + bigWidth(String(page.count)) + 3;
  const out: Element[] = [
    { id: "hcount", type: "text", text: digits, font: "extra_large", color: page.count === 0 ? GREEN : WHITE, x: LEFT, y: 1, align: "top_left" },
    text("hwhat", count === 1 ? "wake-up" : "wake-ups", "small", SOFT, x0, TOP_Y),
    lineElement("pline", page.line, x0, RIGHT, DAY_LINE_Y, DAY_LINE, "front", 3),
  ];
  // The date, where it fits beside the word: always beside one digit; beside two only a narrow date (the other pages carry it).
  if (page.label !== "" && x0 + smallWidth("wake-ups") + DATE_GAP + smallWidth(page.label) <= RIGHT) {
    out.push(text("hwhen", page.label, "small", DIM, RIGHT, TOP_Y, "top_right"));
  }
  return out;
}

function namesFront(page: Extract<Page, { kind: "names" }>): Element[] {
  const room = RIGHT - BESIDE_ICON + 1;
  const gap = 5;
  const total = page.names.reduce((sum, name) => sum + smallWidth(name.text), 0) + gap * (page.names.length - 1);
  const out: Element[] = [
    anim("picon", page.icon, LEFT, 1, true),
    scroller("plabel", page.label, "small", SOFT, BESIDE_ICON, TOP_Y, "top_left", labelRoom(BESIDE_ICON, page.date)),
    ...dateLine(page.date),
  ];
  if (total > room) {
    // Too many names for one row: one scrolling line, in words alone.
    out.push(scroller("pvalue", page.names.map((name) => name.text).join("  "), "small", WHITE, BESIDE_ICON, BOTTOM_Y, "bottom_left", room));
    return out;
  }
  let x = BESIDE_ICON;
  page.names.forEach((name, i) => {
    out.push(text(`pname${i}`, name.text, "small", name.color, x, BOTTOM_Y, "bottom_left"));
    x += smallWidth(name.text) + gap;
  });
  return out;
}

/** The line's colours, in words: a wake-up's tick, and the longest stretch in gold. */
export const KEY_PAGE: Page = {
  kind: "key",
  lines: [
    [
      { text: "Ticks", color: AMBER },
      { text: ": wake-ups", color: SOFT },
    ],
    [
      { text: "Gold", color: GOLD },
      { text: ": longest stretch", color: SOFT },
    ],
  ],
};

/** After a scrolling line's end has come into view, the time left to read it. */
const READ_END_MS = 1500;

/** How long a line needs to be read once: 0 when it fits, or until its end has scrolled into view and been read. */
function lineReadMs(advance: number, room: number): number {
  return advance > room ? SCROLL_DELAY_MS + ((advance - room) * 60000) / SCROLL_RATE + READ_END_MS : 0;
}

/** How long a page needs to be read once, from its longest scrolling line: 0 when everything fits. */
export function pageReadMs(page: Page): number {
  if (page.kind === "hero" || page.kind === "key" || page.kind === "tip") return 0;
  const x = page.icon !== null ? BESIDE_ICON : LEFT;
  const room = RIGHT - x + 1;
  const label = lineReadMs(smallAdvance(page.label), labelRoom(x, page.date));
  if (page.kind === "names") return Math.max(label, lineReadMs(smallAdvance(page.names.map((name) => name.text).join("  ")), room));
  const value = namesControl(page.value) ? 0 : lineReadMs((page.small ? smallAdvance : normalAdvance)(page.value), room);
  return Math.max(label, value);
}

export function pageFront(page: Page): Element[] {
  if (page.kind === "hero") return heroFront(page);
  if (page.kind === "names") return namesFront(page);
  if (page.kind === "key") return [...partsLine("plabel", page.lines[0], LEFT, TOP_Y, "top_left"), ...partsLine("pvalue", page.lines[1], LEFT, BOTTOM_Y, "bottom_left")];
  if (page.kind === "tip") return tipFront(page.tip);
  const x = page.icon !== null ? BESIDE_ICON : LEFT;
  const room = RIGHT - x + 1;
  const out: Element[] = [];
  if (page.icon !== null) out.push(anim("picon", page.icon, LEFT, 1, true));
  out.push(scroller("plabel", page.label, "small", SOFT, x, TOP_Y, "top_left", labelRoom(x, page.date)), ...dateLine(page.date));
  // A value that names a control is drawn small, its name in blue.
  if (namesControl(page.value)) out.push(...buttonLine("pvalue", page.value, page.color, BUTTON_BLUE, x, BOTTOM_Y, "bottom_left"));
  else out.push(scroller("pvalue", page.value, page.small ? "small" : "normal", page.color, x, BOTTOM_Y, "bottom_left", room));
  return out;
}

export interface Card {
  readonly icon: string;
  readonly title: string;
  readonly text: string;
  readonly color: string;
}

export function cardFront(card: Card): Element[] {
  return [
    anim("cicon", card.icon, LEFT, 1, true),
    scroller("ctitle", card.title, "normal", card.color, BESIDE_ICON, TOP_Y, "top_left", RIGHT - BESIDE_ICON + 1),
    scroller("ctext", card.text, "small", SOFT, BESIDE_ICON, BOTTOM_Y, "bottom_left", RIGHT - BESIDE_ICON + 1),
  ];
}

/** A hold in the day on its way (Start to begin the night, OK to pick a night): a bar fills under the title. */
export function holdFront(progress: number, title = "Hold on"): Element[] {
  const room = RIGHT - BESIDE_ICON + 1;
  return [
    ...cardFront({ icon: "moon", title, text: "", color: MOON }),
    rect("dhold", BESIDE_ICON, DAY_HOLD_Y, Math.round(room * progress), 2, MOON),
  ];
}
