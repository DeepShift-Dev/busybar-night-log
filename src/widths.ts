// How wide a text comes out in the small font, for the few places where texts of different colours sit side by
// side on one row, and how far a text in either font runs, for how long a scrolling page needs. The advances of the printable ASCII letters, space (32) to tilde (126), read once from the
// font's own map by tools/text_width.py: a table this small saves the 9 KiB of heap the library's map would take.
const SMALL_ADVANCE: readonly number[] = [
  2, 2, 4, 6, 4, 5, 5, 2, 3, 3, 4, 4, 2, 3, 2, 3, 4, 3, 4,
  4, 4, 4, 4, 4, 4, 4, 2, 3, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5,
  5, 5, 5, 2, 4, 5, 4, 6, 5, 5, 5, 5, 5, 5, 4, 5, 4, 6, 4,
  4, 4, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 3, 4, 4, 2, 3, 4,
  2, 6, 4, 4, 4, 4, 3, 4, 3, 4, 4, 6, 4, 4, 4, 4, 2, 4, 5,
];

/** The same for the normal font. */
const NORMAL_ADVANCE: readonly number[] = [
  5, 3, 4, 6, 6, 8, 7, 2, 3, 3, 4, 6, 3, 4, 4, 5, 6, 6, 6,
  6, 6, 6, 6, 6, 6, 6, 2, 3, 4, 6, 4, 6, 8, 6, 6, 6, 6, 6,
  6, 6, 6, 4, 5, 6, 5, 8, 6, 6, 6, 6, 6, 6, 6, 6, 6, 8, 6,
  6, 6, 3, 5, 3, 6, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 4, 4, 5,
  4, 6, 5, 5, 5, 5, 4, 5, 5, 5, 6, 6, 6, 5, 5, 4, 3, 4, 6,
];

/** How far a text in the normal font moves the next one along. */
export function normalAdvance(text: string): number {
  let sum = 0;
  for (let i = 0; i < text.length; i += 1) sum += NORMAL_ADVANCE[text.charCodeAt(i) - 32] ?? 6;
  return sum;
}

/** How far a text in the small font moves the next one along: the sum of its letters' advances. */
export function smallAdvance(text: string): number {
  let sum = 0;
  for (let i = 0; i < text.length; i += 1) sum += SMALL_ADVANCE[text.charCodeAt(i) - 32] ?? 5;
  return sum;
}

/** Width in pixels of a text in the small font: the advances, less the space after the last letter. */
export function smallWidth(text: string): number {
  return text.length > 0 ? smallAdvance(text) - 1 : 0;
}
