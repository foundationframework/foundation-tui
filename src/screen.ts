// @ottili/foundation-tui — subpath "./screen"
//
// A character grid with a diffing writer.
//
// Terminals are slow at exactly one thing: writing bytes. A renderer that reprints the whole
// screen on every frame is measurably worse over a slow connection, and the measurement is the
// input latency number the renderer ADR turns on — so the buffer diffs and emits only the runs
// that changed. That is also what makes a resize correct rather than merely handled: the new
// buffer is built at the new size and the old one is discarded, instead of the old contents
// being reflowed into a shape they were never laid out for.

import { codePointWidth, pad, sanitizeTerminalText, stringWidth } from './text.js';

export const MODULE_ID = 'ottili.foundation.tui/screen' as const;

export type Style =
  | 'plain'
  | 'muted'
  | 'strong'
  | 'success'
  | 'warning'
  | 'danger'
  | 'informative'
  | 'inverse';

export interface Cell {
  readonly char: string;
  readonly style: Style;
}

const BLANK: Cell = Object.freeze({ char: ' ', style: 'plain' as const });

export class Screen {
  #cells: Cell[][];

  constructor(
    public readonly columns: number,
    public readonly rows: number,
  ) {
    this.#cells = Screen.#blank(columns, rows);
  }

  static #blank(columns: number, rows: number): Cell[][] {
    return Array.from({ length: rows }, () => Array.from({ length: columns }, () => BLANK));
  }

  clear(): void {
    this.#cells = Screen.#blank(this.columns, this.rows);
  }

  /**
   * Write text at a cell position.
   *
   * A wide character claims its second cell explicitly with an empty continuation, so a later
   * write that lands on that column overwrites both halves rather than leaving an orphan.
   */
  write(x: number, y: number, text: string, style: Style = 'plain'): void {
    if (y < 0 || y >= this.rows) return;
    const row = this.#cells[y];
    if (row === undefined) return;
    let cursor = x;
    // Sanitised here rather than at the call sites: a single missed call site is a terminal
    // injection, and there is no way to audit "every caller remembered".
    for (const character of sanitizeTerminalText(text)) {
      if (cursor >= this.columns) break;
      const width = codePointWidth(character.codePointAt(0) ?? 0);
      if (width === 0) continue;
      if (cursor >= 0) row[cursor] = Object.freeze({ char: character, style });
      if (width === 2) {
        if (cursor + 1 < this.columns && cursor + 1 >= 0) {
          row[cursor + 1] = Object.freeze({ char: '', style });
        }
      }
      cursor += width;
    }
  }

  writeLine(y: number, text: string, style: Style = 'plain'): void {
    this.write(0, y, pad(text, this.columns), style);
  }

  cellAt(x: number, y: number): Cell {
    return this.#cells[y]?.[x] ?? BLANK;
  }

  /** The screen as plain lines. Continuation cells are dropped, so widths come out right. */
  toLines(): readonly string[] {
    return Object.freeze(
      this.#cells.map((row) =>
        row
          .map((cell) => cell.char)
          .join('')
          .replace(/\s+$/, ''),
      ),
    );
  }

  /**
   * The runs that differ from another screen.
   *
   * Returned rather than written, so the caller decides what to do with them and the tests can
   * count them. A frame that changed one status word should produce one run; if it produces
   * eighty, something is rebuilding the whole layout and the latency measurement will say so.
   */
  diff(previous: Screen): readonly {
    readonly x: number;
    readonly y: number;
    readonly text: string;
    readonly style: Style;
  }[] {
    const runs: { x: number; y: number; text: string; style: Style }[] = [];
    for (let y = 0; y < this.rows; y += 1) {
      let run: { x: number; y: number; text: string; style: Style } | null = null;
      for (let x = 0; x < this.columns; x += 1) {
        const now = this.cellAt(x, y);
        const before = previous.rows > y && previous.columns > x ? previous.cellAt(x, y) : BLANK;
        const same = now.char === before.char && now.style === before.style;
        if (same) {
          if (run !== null) {
            runs.push(run);
            run = null;
          }
          continue;
        }
        if (run !== null && run.style === now.style) {
          run.text += now.char;
          continue;
        }
        if (run !== null) runs.push(run);
        run = { x, y, text: now.char, style: now.style };
      }
      if (run !== null) runs.push(run);
    }
    return Object.freeze(runs);
  }
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const BOX = Object.freeze({
  topLeft: '┌',
  topRight: '┐',
  bottomLeft: '└',
  bottomRight: '┘',
  horizontal: '─',
  vertical: '│',
});

/** A framed region with an optional title. Titles are truncated, never allowed to break the box. */
export function drawFrame(
  screen: Screen,
  rect: Rect,
  title?: string,
  style: Style = 'plain',
): void {
  if (rect.width < 2 || rect.height < 2) return;
  const inner = rect.width - 2;
  const top =
    title === undefined || title.length === 0
      ? BOX.horizontal.repeat(inner)
      : (() => {
          const label = ` ${title} `;
          const shown = stringWidth(label) > inner ? pad(label, inner) : label;
          return shown + BOX.horizontal.repeat(Math.max(0, inner - stringWidth(shown)));
        })();
  screen.write(rect.x, rect.y, BOX.topLeft + top + BOX.topRight, style);
  for (let y = rect.y + 1; y < rect.y + rect.height - 1; y += 1) {
    screen.write(rect.x, y, BOX.vertical, style);
    screen.write(rect.x + rect.width - 1, y, BOX.vertical, style);
  }
  screen.write(
    rect.x,
    rect.y + rect.height - 1,
    BOX.bottomLeft + BOX.horizontal.repeat(inner) + BOX.bottomRight,
    style,
  );
}

/**
 * Split a width between a fixed sidebar and the rest.
 *
 * Below the threshold the sidebar is dropped entirely rather than squeezed. A four-column
 * navigation rail is not a narrow navigation; it is a column of truncated first letters, and the
 * terminal equivalent of the mobile breakpoint is to hide it and reach it with a key.
 */
export function splitFrame(
  columns: number,
  rows: number,
  sidebarWidth = 22,
): {
  readonly sidebar: Rect | null;
  readonly main: Rect;
  readonly status: Rect;
} {
  const statusHeight = 1;
  const body = Math.max(1, rows - statusHeight);
  if (columns < sidebarWidth * 2) {
    return {
      sidebar: null,
      main: { x: 0, y: 0, width: columns, height: body },
      status: { x: 0, y: body, width: columns, height: statusHeight },
    };
  }
  return {
    sidebar: { x: 0, y: 0, width: sidebarWidth, height: body },
    main: { x: sidebarWidth, y: 0, width: columns - sidebarWidth, height: body },
    status: { x: 0, y: body, width: columns, height: statusHeight },
  };
}
