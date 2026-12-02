// The back display, the owner's side: at night the night's line in dim grey with the help lines under it. In the day
// the whole report of the night shown (its date and count, then a fact a row: when you woke, the longest stretch, in
// bed, awake, what woke you, the gaps, the average), and beside the pages about the two weeks their chart instead (the
// night's line with hour labels, a bar for each night, the average); two help lines at the foot. Its words are all in
// the small font: BUSY's guidelines keep the tiny one off the back display.
import { placer, type LineView, type LinePalette } from "./linepicture.ts";
import type { Element } from "./screen.ts";
import {
  AVERAGE_GREY,
  BAR_GREY,
  DIM,
  GOLD,
  RULE_GREY,
  SOFT,
  TOP_Y,
  WHITE,
  ZERO_GREY,
  lineElement,
  rect,
  text,
} from "./draw.ts";
import type { NightView } from "./views.ts";

/** The night's help on the back display, as dim as its line. */
const NIGHT_HELP_COLOR = "#484848FF";

/** The back display's help at night: presses and the turn, the holds, then Back. */
export const NIGHT_HELP: readonly string[] = ["START: LOG   OK: LOG   TURN: LOOK", "HOLD START: GOOD MORNING", "HOLD OK: BACK IN BED   BACK: LEAVE"];
/** The same in the seconds after a press, while the wheel says who woke you (or Undo) and OK carries it out. */
export const NIGHT_HELP_TAGGING: readonly string[] = ["OK: PICK   TURN: WHY OR UNDO", NIGHT_HELP[1], NIGHT_HELP[2]];

/** The night line on the back display, in greys. */
const NIGHT_BACK: LinePalette = { track: "#141414FF", elapsed: "#303030FF", now: "#707070FF", tick: "#585858FF", awake: "#303030FF", best: GOLD, tags: null };
const DAY_BACK: LinePalette = { track: ZERO_GREY, elapsed: ZERO_GREY, now: WHITE, tick: WHITE, awake: "#A0A0A0FF", best: GOLD, tags: null };

// The back display: 160x80, of which the right 12 px are the firmware's status bar. Its small words are in the small
// font: BUSY's guidelines keep the tiny one off the back display, where it reads poorly.
const BACK_LEFT = 2;
const BACK_RIGHT = 146;
const BACK_LINE_X0 = 4;
const BACK_LINE_X1 = 143;
const BACK_RULE_Y = 9;
const BACK_LABEL_Y = 11;
const BACK_LINE_Y = 23;
const BACK_NIGHT_LINE_Y = 32;
const CHART_BASE = 57;
const CHART_HEIGHT = 22;
const BAR_WIDTH = 7;
const BAR_STEP = 10;
/** The help lines at the foot, in capitals: rows 67 to 71 and 74 to 78, the last row left clear; at night three lines,
 * from row 60. */
const BACK_HELP_Y = [65, 72];
const BACK_NIGHT_HELP_Y = [58, 65, 72];
/** Room for a help line: the back display less its margins and the firmware's status bar. */
export const BACK_TEXT_ROOM = BACK_RIGHT - BACK_LEFT + 1;

/** The back display at night: the same line and the help lines under it, all in dim grey. With "Nothing", dark. */
export function nightBack(view: NightView): Element[] {
  if (view.show === "dark" && view.top === null) return [];
  const out = [lineElement("mline", view.line, BACK_LINE_X0, BACK_LINE_X1, BACK_NIGHT_LINE_Y, NIGHT_BACK, "back", 2)];
  (view.tagging ? NIGHT_HELP_TAGGING : NIGHT_HELP).forEach((line, i) =>
    out.push(text(`mhelp${i}`, line, "small", NIGHT_HELP_COLOR, BACK_LEFT, BACK_NIGHT_HELP_Y[i], "top_left", "back")),
  );
  return out;
}

/** A row of the night's report: its label (empty on a row that carries on the one above) and its value. */
export interface ReportRow {
  readonly label: string;
  readonly value: string;
}

interface BackTop {
  readonly title: string;
  readonly right: string;
  /** The two help lines, `CONTROL: ACTION` pairs; an empty first line is left out. */
  readonly help: readonly string[];
}

export type BackDay =
  /** Before the first night: what to do. */
  | (BackTop & { readonly kind: "empty" })
  /** The night's report, a fact a row. */
  | (BackTop & { readonly kind: "report"; readonly rows: readonly ReportRow[] })
  /** The two weeks: the night's line, and a bar for each night. */
  | (BackTop & {
      readonly kind: "chart";
      readonly line: LineView;
      /** Hour labels for the line: the moment and its text. */
      readonly labels: readonly { readonly t: number; readonly text: string }[];
      /** The nights of the chart, oldest first: the count (null when not logged), its weekday letter, if selected. */
      readonly bars: readonly { readonly count: number | null; readonly letter: string; readonly selected: boolean }[];
      /** The average over the logged nights, drawn as a line across the bars; null with under two nights. */
      readonly average: number | null;
    });

/** The report: its rows from y 11, 7 apart (seven rows, rows 13 to 59 lit, clear of the help lines), labels dim at
 * the left and values from REPORT_X, which leaves room for the widest label ("Unlogged", 30 px). */
const REPORT_Y = 11;
const REPORT_STEP = 7;
export const REPORT_ROWS = 7;
const REPORT_X = 36;
/** Room for a value: from REPORT_X to the right margin. */
export const REPORT_ROOM = BACK_RIGHT - REPORT_X + 1;
/** Room for a label: up to the values, less a gap. */
export const REPORT_LABEL_ROOM = REPORT_X - BACK_LEFT - 4;

/** What the back display says before the first night, and where its lines start and how far apart. */
const EMPTY_LINES: readonly string[] = ["Leave me open tonight.", "Press Start when you wake.", "Your night shows here."];
const EMPTY_Y = 16;
const EMPTY_STEP = 14;

/** The back display in the day. */
export function dayBack(view: BackDay): Element[] {
  const out: Element[] = [
    text("btitle", view.title, "small", WHITE, BACK_LEFT, TOP_Y, "top_left", "back"),
    text("bright", view.right, "small", SOFT, BACK_RIGHT, TOP_Y, "top_right", "back"),
    rect("brule", BACK_LEFT, BACK_RULE_Y, BACK_RIGHT - BACK_LEFT + 1, 1, RULE_GREY, "back"),
  ];
  view.help.forEach((line, i) => {
    if (line !== "") out.push(text(`bhelp${i}`, line, "small", DIM, BACK_LEFT, BACK_HELP_Y[i], "top_left", "back"));
  });
  if (view.kind === "empty") {
    EMPTY_LINES.forEach((line, i) => out.push(text(`bempty${i}`, line, "small", i === 1 ? WHITE : SOFT, BACK_LEFT + 4, EMPTY_Y + i * EMPTY_STEP, "top_left", "back")));
    return out;
  }
  if (view.kind === "report") {
    view.rows.forEach((row, i) => {
      const y = REPORT_Y + i * REPORT_STEP;
      if (row.label !== "") out.push(text(`brl${i}`, row.label, "small", DIM, BACK_LEFT, y, "top_left", "back"));
      out.push(text(`brv${i}`, row.value, "small", WHITE, REPORT_X, y, "top_left", "back"));
    });
    return out;
  }
  const at = placer(view.line, BACK_LINE_X0, BACK_LINE_X1);
  view.labels.forEach((label, i) => out.push(text(`bl${i}`, label.text, "small", DIM, at(label.t), BACK_LABEL_Y, "top_mid", "back")));
  out.push(lineElement("bline", view.line, BACK_LINE_X0, BACK_LINE_X1, BACK_LINE_Y, DAY_BACK, "back", 4));
  const most = Math.max(3, ...view.bars.map((bar) => bar.count ?? 0));
  const height = (count: number): number => Math.round((count / most) * CHART_HEIGHT);
  if (view.average !== null) {
    // Drawn under the bars, so it shows between them as a broken line.
    out.push(rect("bavg", BACK_LINE_X0 - 2, CHART_BASE - height(view.average), view.bars.length * BAR_STEP + 1, 1, AVERAGE_GREY, "back"));
  }
  view.bars.forEach((bar, i) => {
    const x = BACK_LINE_X0 + i * BAR_STEP;
    const color = bar.selected ? WHITE : BAR_GREY;
    if (bar.count === null) {
      out.push(rect(`bb${i}`, x + 1, CHART_BASE - 1, BAR_WIDTH - 2, 1, RULE_GREY, "back", 1));
    } else {
      const tall = bar.count === 0 ? 1 : Math.max(2, height(bar.count));
      out.push(rect(`bb${i}`, x, CHART_BASE - tall, BAR_WIDTH, tall, bar.count === 0 ? ZERO_GREY : color, "back", 1));
      out.push(text(`bc${i}`, String(bar.count), "small", color, x + 4, CHART_BASE - tall - 8, "top_mid", "back"));
    }
    out.push(text(`bd${i}`, bar.letter, "small", bar.selected ? WHITE : DIM, x + 4, CHART_BASE, "top_mid", "back"));
  });
  return out;
}
