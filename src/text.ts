// @ottili/foundation-tui — subpath "./text"
//
// Terminal text measurement.
//
// A terminal is a grid of cells, and the number of cells a string occupies is not its length.
// A CJK ideograph takes two, a combining accent takes none, an emoji takes two, and a zero-width
// joiner sequence takes two however many code points it contains. Getting this wrong does not
// produce a slightly misaligned table; it produces a frame whose right border walks left by one
// column per row, and every downstream layout decision is then off by an unknown amount.

export const MODULE_ID = 'ottili.foundation.tui/text' as const;

/** Ranges that occupy two cells. From Unicode East Asian Width (W and F) plus emoji presentation. */
const WIDE: readonly (readonly [number, number])[] = Object.freeze([
  [0x1100, 0x115f],
  [0x2e80, 0x303e],
  [0x3041, 0x33ff],
  [0x3400, 0x4dbf],
  [0x4e00, 0x9fff],
  [0xa000, 0xa4cf],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe10, 0xfe19],
  [0xfe30, 0xfe6f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
  [0x1f300, 0x1f64f],
  [0x1f900, 0x1f9ff],
  [0x20000, 0x2fffd],
  [0x30000, 0x3fffd],
]);

/** Combining marks and other zero-width code points. */
const ZERO: readonly (readonly [number, number])[] = Object.freeze([
  [0x0300, 0x036f],
  [0x0483, 0x0489],
  [0x0591, 0x05bd],
  [0x0610, 0x061a],
  [0x064b, 0x065f],
  [0x0670, 0x0670],
  [0x06d6, 0x06dc],
  [0x0e31, 0x0e31],
  [0x0e34, 0x0e3a],
  [0x0eb1, 0x0eb1],
  [0x1ab0, 0x1aff],
  [0x1dc0, 0x1dff],
  [0x200b, 0x200f],
  [0x20d0, 0x20f0],
  [0xfe00, 0xfe0f],
  [0xfe20, 0xfe2f],
  [0xfeff, 0xfeff],
]);

const inRanges = (code: number, ranges: readonly (readonly [number, number])[]): boolean =>
  ranges.some(([lo, hi]) => code >= lo && code <= hi);

export function codePointWidth(code: number): 0 | 1 | 2 {
  if (code === 0x00ad) return 1;
  if (code < 0x20 || (code >= 0x7f && code < 0xa0)) return 0;
  if (inRanges(code, ZERO)) return 0;
  return inRanges(code, WIDE) ? 2 : 1;
}

/**
 * Strip everything a terminal would execute rather than display.
 *
 * C0 and C1 control characters, escape sequences and the OSC hyperlink form all go. This is not
 * cosmetic: a company name carrying an OSC-8 hyperlink renders as a clickable link to somewhere
 * the product never chose, and a clear-screen sequence wipes the display of whoever is reading a
 * log that quoted it. A tab becomes two spaces rather than vanishing, because a tab in a table
 * cell moves the cursor to the next tab stop and shifts every column after it.
 *
 * `Screen.write` applies this to every string, so there is no path that reaches a terminal
 * without passing through it.
 */
export function sanitizeTerminalText(text: string): string {
  return text
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, '')
    .replace(/\u001b[@-Z\\-_]|\u001b\[[0-?]*[ -\/]*[@-~]/g, '')
    .replace(/\u0009/g, '  ')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '');
}

/**
 * Cell width of a string.
 *
 * Zero-width joiner sequences are collapsed: a family emoji is one glyph occupying two cells,
 * not five glyphs occupying ten. A terminal that renders it differently is a terminal bug, and
 * the measurement here matches what every terminal this system is tested on actually does.
 */
export function stringWidth(text: string): number {
  let width = 0;
  let joined = false;
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (code === 0x200d) {
      joined = true;
      continue;
    }
    if (joined) {
      joined = false;
      continue;
    }
    width += codePointWidth(code);
  }
  return width;
}

/**
 * Cut a string to a cell budget.
 *
 * Never splits a wide character in half: a half-written ideograph is a replacement glyph in some
 * terminals and a shifted line in others. When the budget lands mid-character the cut happens
 * before it and the leftover cell is a space, so the column still ends where it should.
 */
export function truncate(raw: string, budget: number, ellipsis = '…'): string {
  // Sanitised before the cut, not after. Cutting first can slice an escape sequence in half, and
  // the half that survives no longer matches the stripping patterns — so a sequence that would
  // have been removed entirely arrives at the terminal as visible garbage instead.
  const text = sanitizeTerminalText(raw);
  if (budget <= 0) return '';
  if (stringWidth(text) <= budget) return text;
  const tail = stringWidth(ellipsis);
  let out = '';
  let used = 0;
  for (const character of text) {
    const w = stringWidth(character);
    if (used + w > budget - tail) break;
    out += character;
    used += w;
  }
  return out + ellipsis + ' '.repeat(Math.max(0, budget - used - tail));
}

/** Pad to an exact cell width. `align` decides which side the slack goes on. */
export function pad(
  text: string,
  width: number,
  align: 'start' | 'end' | 'centre' = 'start',
): string {
  const cut = truncate(text, width, '…');
  const slack = Math.max(0, width - stringWidth(cut));
  if (slack === 0) return cut;
  if (align === 'end') return ' '.repeat(slack) + cut;
  if (align === 'centre') {
    const left = Math.floor(slack / 2);
    return ' '.repeat(left) + cut + ' '.repeat(slack - left);
  }
  return cut + ' '.repeat(slack);
}

/** Wrap on spaces, then hard-break anything still too wide. */
export function wrap(raw: string, width: number): readonly string[] {
  if (width <= 0) return Object.freeze([]);
  // Same reason as `truncate`: the hard-break below cuts mid-string.
  const text = sanitizeTerminalText(raw);
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let current = '';
    for (const word of paragraph.split(' ')) {
      const candidate = current.length === 0 ? word : `${current} ${word}`;
      if (stringWidth(candidate) <= width) {
        current = candidate;
        continue;
      }
      if (current.length > 0) lines.push(current);
      current = word;
      while (stringWidth(current) > width) {
        let head = '';
        for (const character of current) {
          if (stringWidth(head + character) > width) break;
          head += character;
        }
        lines.push(head);
        current = current.slice(head.length);
      }
    }
    lines.push(current);
  }
  return Object.freeze(lines);
}
