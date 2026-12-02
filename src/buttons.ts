// The BUSY Bar's buttons on the front display: their pictures for the tip cards, and their names in button blue
// wherever words say which control to use.
//
// Pictures: the buttons drawn the way they look from above, matching the bar's real buttons: Start/Pause is a wide
// plate whose front edge is the longest, OK is the round wheel, Back a small round button. Each is one xpmbitmap element in the corner left of the
// card's words. By day Night Log's tips show these pictures moving (make_art.py draws them on the same patterns,
// colours and places); at night they stand still, in the night's dim colours.
//
// Names: a line names a control in braces, "{Start}: log", "{Hold OK}: in bed". The braces are never drawn: the
// control's name is drawn in button blue (at night, the blue dimmed to the light of the words around it) and the
// rest in the line's own colour, side by side. Braces mark only the words that name the control, so "Back in bed",
// an action, stays in the line's colour.
import type { Element } from "./screen.ts";
import { smallAdvance, smallWidth } from "./widths.ts";

/** The colour of a control's name on the front display ("Start", "OK", "Back", "Turn", "Hold OK"): blue for info. */
export const BUTTON_BLUE = "#66CCFFFF";

/** Which button a card is about, and how: the wheel turned, pressed or held, Start/Pause pressed or held, Back. */
export type Button = "turn" | "start" | "ok" | "hold" | "holdStart" | "back";

const START = ["..########..", ".##########.", "############", "############", "############"];
const WHEEL = [
  "...#####...",
  "..#.....#..",
  ".#.......#.",
  "#...ooo...#",
  "#..ooooo..#",
  "#..ooooo..#",
  "#..ooooo..#",
  "#...ooo...#",
  ".#.......#.",
  "..#.....#..",
  "...#####...",
];
const BACK = ["..###..", ".#*###.", "#**####", "#*****#", "#**####", ".#*###.", "..###.."];

/** A picture's three colours: the button's body, the part that is lit, and a held button's amber. */
export interface ButtonColors {
  readonly body: string;
  readonly lit: string;
  readonly held: string;
}

/** The shared colours, the same in every app: grey, white, and amber for a hold. */
export const DAY_BUTTONS: ButtonColors = { body: "#B0B0B0", lit: "#FFFFFF", held: "#FFB020" };

/** Which of a picture's colours a letter takes. */
type Tone = keyof ButtonColors;

/** Rows, which part each letter is, and where the picture sits so that it is centred in the 12x16 corner. */
const PICTURES: Record<Button, { rows: readonly string[]; parts: Record<string, Tone>; x: number; y: number }> = {
  // Turning: the ring is what moves, so it is the lit part.
  turn: { rows: WHEEL, parts: { "#": "lit", o: "body" }, x: 1, y: 2 },
  start: { rows: START, parts: { "#": "body" }, x: 1, y: 5 },
  // Pressing the wheel lights its centre; holding a button lights it amber.
  ok: { rows: WHEEL, parts: { "#": "body", o: "lit" }, x: 1, y: 2 },
  hold: { rows: WHEEL, parts: { "#": "body", o: "held" }, x: 1, y: 2 },
  holdStart: { rows: START, parts: { "#": "held" }, x: 1, y: 5 },
  back: { rows: BACK, parts: { "#": "body", "*": "lit" }, x: 3, y: 4 },
};

/** The picture of a button, as an XPM2 bitmap with a clear background. */
export function buttonPicture(button: Button, id = "h_btn", colors: ButtonColors = DAY_BUTTONS): Element {
  const { rows, parts, x, y } = PICTURES[button];
  const letters = Object.keys(parts);
  const data = [
    "! XPM2",
    `${rows[0].length} ${rows.length} ${letters.length + 1} 1`,
    ". c none",
    ...letters.map((letter) => `${letter} c ${colors[parts[letter]]}`),
    ...rows,
  ].join("\n");
  return { id, type: "xpmbitmap", data, x, y, align: "top_left" };
}

/** A line cut into its parts: each control's name (in braces in the line), and the words between. */
export function controlParts(value: string): { text: string; control: boolean }[] {
  const parts: { text: string; control: boolean }[] = [];
  let rest = value;
  for (let open = rest.indexOf("{"); open >= 0; open = rest.indexOf("{")) {
    const close = rest.indexOf("}", open);
    if (close < 0) break;
    if (open > 0) parts.push({ text: rest.slice(0, open), control: false });
    parts.push({ text: rest.slice(open + 1, close), control: true });
    rest = rest.slice(close + 1);
  }
  if (rest !== "") parts.push({ text: rest, control: false });
  return parts;
}

/** The line as it reads, without its braces. */
export function plain(value: string): string {
  return value.replace(/[{}]/g, "");
}

/** Whether a line names a control. */
export function namesControl(value: string): boolean {
  return controlParts(value).some((part) => part.control);
}

export type LineAlign = "top_left" | "bottom_left" | "top_right" | "bottom_right";

/** A run of text and its colour, one part of a line drawn in several colours. */
export interface Part {
  readonly text: string;
  readonly color: string;
}

/**
 * A line of `small` text on the front display in several colours: one text element per part, side by side, under ids
 * `id`, `id_1`, `id_2`... A space that starts a part is left as room instead, as the bar may not draw a leading space.
 * A line aligned right ends at `x`, as one text would.
 */
export function partsLine(id: string, parts: readonly Part[], x: number, y: number, align: LineAlign): Element[] {
  const right = align === "top_right" || align === "bottom_right";
  const partAlign = align === "top_right" ? "top_left" : align === "bottom_right" ? "bottom_left" : align;
  const out: Element[] = [];
  let at = right ? x - smallWidth(parts.map((part) => part.text).join("")) + 1 : x;
  parts.forEach((part, i) => {
    const trimmed = part.text.replace(/^ +/, "");
    at += smallAdvance(part.text.slice(0, part.text.length - trimmed.length));
    if (trimmed === "") return;
    out.push({ id: i === 0 ? id : `${id}_${i}`, type: "text", text: trimmed.replace(/ +$/, ""), font: "small", color: part.color, x: at, y, align: partAlign });
    at += smallAdvance(trimmed);
  });
  return out;
}

/** A line with every control's name (in braces) in `blue` and the rest in `color`. */
export function buttonLine(id: string, value: string, color: string, blue: string, x: number, y: number, align: LineAlign): Element[] {
  return partsLine(id, controlParts(value).map((part) => ({ text: part.text, color: part.control ? blue : color })), x, y, align);
}
