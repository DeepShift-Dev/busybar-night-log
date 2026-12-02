// The night line as one picture: the track, the part of the night gone, the hour marks, the longest stretch in gold,
// a tick for each wake-up (with its time awake), "now", and the replay's head, painted into one small XPM image.
//
// Why a picture and not a rectangle for each mark: the bar keeps at most 100 elements for an app, on both displays
// together, and a night of many wake-ups would need two for each, on each display. As one element a line costs the
// same whatever the night held. Pure, so tools/rules.test.ts checks it in Node.
import type { Gap, Wake } from "./nights.ts";

export interface LineView {
  /** The ends of the line, in seconds since 1970. */
  readonly start: number;
  readonly end: number;
  /** Now, while the night runs: the part gone is brighter, with a mark; 0 for a past night. */
  readonly now: number;
  readonly wakes: readonly Wake[];
  /** Whole hours between the ends, for the marks under the line. */
  readonly hours: readonly number[];
  /** The longest stretch, picked out; null for none. */
  readonly best: Gap | null;
  /** While the night replays: only what happened up to this moment is drawn; 0 for all of it. */
  readonly reveal: number;
}

/** The colours of a line, as #RRGGBB or #RRGGBBAA (the alpha is dropped: the picture's pixels are opaque). */
export interface LinePalette {
  readonly track: string;
  readonly elapsed: string;
  readonly now: string;
  readonly tick: string;
  readonly awake: string;
  readonly best: string;
  /** Wake-ups by their tag (0 for none, then the names), or null to draw every tick in `tick`. */
  readonly tags: readonly string[] | null;
}

/** The function that places a moment between two columns. */
export function placer(view: LineView, x0: number, x1: number): (t: number) => number {
  const span = Math.max(60, view.end - view.start);
  return (t) => x0 + Math.round(Math.min(1, Math.max(0, (t - view.start) / span)) * (x1 - x0));
}

/** The letters the picture's colours are written with; "." is clear. */
const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEF";

/** A line's picture and the row of it where the track lies. */
export interface LinePicture {
  /** XPM2 text, as the bar's xpmbitmap element takes it. */
  readonly data: string;
  readonly width: number;
  readonly height: number;
  /** The row of the picture the track lies on: the picture goes this many rows above the track. */
  readonly trackRow: number;
}

/**
 * Paints a line `width` pixels wide. Ticks stand `tall` pixels above the track, and the hour marks lie one row
 * below it. Later marks are painted over earlier ones, in the order the rectangles used to be stacked.
 */
export function linePicture(view: LineView, width: number, tall: number, palette: LinePalette): LinePicture {
  const trackRow = Math.max(tall, 2);
  const height = trackRow + 2;
  const at = placer(view, 0, width - 1);
  const colors: string[] = [];
  const cells = new Uint8Array(width * height);
  const paint = (x: number, y: number, color: string): void => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    let key = colors.indexOf(color);
    if (key < 0) {
      colors.push(color);
      key = colors.length - 1;
    }
    cells[y * width + x] = key + 1;
  };
  const run = (from: number, to: number, y: number, color: string): void => {
    for (let x = from; x <= to; x += 1) paint(x, y, color);
  };

  const until = view.reveal > 0 ? view.reveal : Infinity;
  const head = view.reveal > 0 ? at(view.reveal) : width - 1;
  run(0, head, trackRow, palette.track);
  for (const hour of view.hours) if (hour <= until) paint(at(hour), trackRow + 1, palette.track);
  if (view.now > 0) run(0, at(view.now), trackRow, palette.elapsed);
  if (view.best !== null && view.best[0] < until) run(at(view.best[0]), at(Math.min(view.best[1], until)), trackRow, palette.best);
  for (const wake of view.wakes) {
    if (wake.at > until) continue;
    const x = at(wake.at);
    if (wake.back > wake.at) run(x, at(Math.min(wake.back, until)), trackRow - 1, palette.awake);
  }
  for (const wake of view.wakes) {
    if (wake.at > until) continue;
    const x = at(wake.at);
    const color = palette.tags !== null ? (palette.tags[wake.tag] ?? palette.tick) : palette.tick;
    for (let y = trackRow - tall; y < trackRow; y += 1) paint(x, y, color);
  }
  if (view.now > 0) for (let y = trackRow - 2; y <= trackRow; y += 1) paint(at(view.now), y, palette.now);
  if (view.reveal > 0) for (let y = trackRow - 1; y <= trackRow; y += 1) paint(head, y, palette.now);

  const lines = ["! XPM2", `${width} ${height} ${colors.length + 1} 1`, ". c none"];
  colors.forEach((color, k) => lines.push(`${LETTERS[k]} c ${color.slice(0, 7)}`));
  for (let y = 0; y < height; y += 1) {
    const row: string[] = [];
    for (let x = 0; x < width; x += 1) {
      const key = cells[y * width + x];
      row.push(key === 0 ? "." : LETTERS[key - 1]);
    }
    lines.push(row.join(""));
  }
  return { data: lines.join("\n"), width, height, trackRow };
}
