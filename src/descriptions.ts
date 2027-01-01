// @ottili/foundation-tui — subpath "./descriptions"
//
// The renderer-neutral primitive descriptions: AppFrame, Table, Dialog and Error/Degraded state.
//
// `primitives.ts` writes straight into a `Screen` buffer — it *is* the drawing adapter. This
// module is a layer above that: each function turns a state into a plain, renderer-neutral
// cell/box description (a grid of styled cells plus the frame's dimensions, title and border
// tone), with no assumption about a specific terminal library. The description is the contract
// a future ANSI, sixel or DOM-text adapter can render, and it is what makes Rooke's own TUI
// "build on the foundation" rather than on a fixed backend.
//
// The intent→tone mapping is the bridge from the semantic token layer (`./tokens`) and the
// shared `Intent` vocabulary to this package's renderer-neutral `Style` intermediate, so a
// caller never guesses that "danger" means the `danger` style.

import type { Intent } from '@ottili/foundation-contracts/renderer';
import { describeError } from '@ottili/foundation-core/errors';
import { orderedColumns, type ColumnDef, type Row } from '@ottili/foundation-design/grid';
import type { Style } from './screen.js';
import { pad, stringWidth, truncate, wrap } from './text.js';
import type { RendererTokens } from './tokens.js';

export const MODULE_ID = 'ottili.foundation.tui/descriptions' as const;

export type Translate = (key: string) => string;

const INTENT_STYLE: Readonly<Record<Intent, Style>> = Object.freeze({
  neutral: 'plain',
  informative: 'informative',
  success: 'success',
  warning: 'warning',
  danger: 'danger',
});

/** The renderer-neutral style a semantic intent reads as. */
export function intentStyle(intent: Intent): Style {
  return INTENT_STYLE[intent] ?? 'plain';
}

/** One laid-out cell: text already padded/truncated to its width. */
export interface CellDatum {
  readonly text: string;
  readonly width: number;
  readonly style: Style;
}

/** A row of laid-out cells, summing to the row's interior width. */
export interface RowDatum {
  readonly cells: readonly CellDatum[];
}

/**
 * The neutral box description every primitive returns.
 *
 * `width`/`height` are the *outer* box, so a backend can frame it; `rows` are interior content
 * already laid out to `width - 2`. The description commits to no terminal — it is a grid plus
 * frame metadata a renderer can draw anywhere.
 */
export interface BoxDescription {
  readonly kind: BoxKind;
  /** The frame title, when the primitive has one. */
  readonly title?: string;
  /** The frame border tone. */
  readonly borderStyle: Style;
  /** Interior content rows. */
  readonly rows: readonly RowDatum[];
  /** A single-line footer (the app frame's status line); absent for other primitives. */
  readonly footer?: RowDatum;
  /** Outer box width in columns. */
  readonly width: number;
  /** Outer box height in rows (interior rows + frame). */
  readonly height: number;
}

export type BoxKind =
  | 'app-frame'
  | 'table'
  | 'dialog'
  | 'error'
  | 'degraded';

const interior = (width: number): number => Math.max(1, width - 2);

/** A text cell laid out to a width budget. `align` decides where the slack goes. */
function cell(
  text: string,
  width: number,
  style: Style = 'plain',
  align: 'start' | 'end' = 'start',
): CellDatum {
  return Object.freeze({ text: pad(text, width, align), width, style });
}

function row(width: number, cells: readonly CellDatum[]): RowDatum {
  return Object.freeze({ cells: Object.freeze(cells) });
}

/** A single full-width content line. */
function line(width: number, text: string, style: Style = 'plain'): RowDatum {
  return row(width, [cell(text, width, style)]);
}

// ------------------------------------------------------------------------------ app frame

export interface AppFrameInput {
  readonly title: string;
  readonly navigation: readonly { readonly label: string; readonly current?: boolean }[];
  readonly body: readonly { readonly text: string; readonly style?: Style }[];
  readonly statusLeft: string;
  readonly statusRight: string;
}

/**
 * The whole application frame as a description.
 *
 * Mirrors `splitFrame`: below the narrow threshold the navigation rail is dropped rather than
 * squeezed (a four-column rail is a column of truncated initials, not navigation) and a muted
 * hint stands in for it; above the threshold the nav renders as a rail of items. The frame title
 * becomes the box title and the status line the footer. A pure box description — the same shape
 * the imperative `renderShell` draws, but with no screen buffer involved.
 */
export function describeAppFrame(
  input: AppFrameInput,
  width: number,
  height: number,
  tokens: RendererTokens,
): BoxDescription {
  const inner = interior(width);
  const sidebarThreshold = 44;
  const hasSidebar = width >= sidebarThreshold;
  const bodyBudget = Math.max(0, height - 4);
  const rendered: RowDatum[] = [];

  if (hasSidebar) {
    for (const item of input.navigation) {
      if (rendered.length >= bodyBudget) break;
      const marker = item.current === true ? '›' : ' ';
      rendered.push(
        line(inner, `${marker} ${truncate(item.label, inner - 2)}`, item.current === true ? 'strong' : 'plain'),
      );
    }
  } else {
    rendered.push(line(inner, `navigation collapsed (${input.navigation.length})`, 'muted'));
  }

  for (const content of input.body) {
    if (rendered.length >= bodyBudget) break;
    rendered.push(line(inner, truncate(content.text, inner), content.style ?? 'plain'));
  }

  const rightWidth = Math.max(0, inner - stringWidth(input.statusLeft));
  const right = truncate(input.statusRight, rightWidth);
  const footer = row(inner, [
    cell(input.statusLeft, inner - stringWidth(right), 'muted'),
    cell(right, stringWidth(right), 'muted'),
  ]);

  return Object.freeze({
    kind: 'app-frame' as const,
    title: input.title,
    borderStyle: 'plain',
    rows: Object.freeze(rendered),
    footer,
    width,
    height: Math.min(height, rendered.length + 3),
  });
}

// ---------------------------------------------------------------------------------- table

/**
 * A table as a box description.
 *
 * Uses the same column-fit decision as `renderTable` (columns keep their proportional width until
 * one would fall below its minimum, then the narrowest are dropped from the right), but emits a
 * grid of styled cells instead of writing to a screen: the header row is `strong`, the rule
 * `muted`, the body `plain`, and numeric columns right-align — matching the DOM grid. The
 * returned rows let a renderer frame the table or render it inline without owning the layout.
 */
export function describeTable(
  columns: readonly ColumnDef[],
  rows: readonly Row[],
  width: number,
  translate: Translate,
  tokens: RendererTokens,
): BoxDescription {
  const gap = 1;
  let visible = orderedColumns(columns).slice();
  const fits = (): boolean =>
    visible.reduce((sum, column) => sum + Math.max(column.minWidth, 0), 0) +
      gap * Math.max(0, visible.length - 1) <=
    width;
  while (visible.length > 1 && !fits()) visible = visible.slice(0, -1);

  const totalDeclared = visible.reduce((sum, column) => sum + column.width, 0) || 1;
  const usable = Math.max(0, width - gap * Math.max(0, visible.length - 1));
  const widths: Record<string, number> = {};
  let assigned = 0;
  visible.forEach((column, index) => {
    const share =
      index === visible.length - 1
        ? usable - assigned
        : Math.max(column.minWidth, Math.floor((column.width / totalDeclared) * usable));
    widths[column.id] = Math.max(0, share);
    assigned += widths[column.id] ?? 0;
  });

  const renderRow = (values: readonly { readonly text: string; readonly align?: 'start' | 'end'; readonly style?: Style }[]): RowDatum =>
    row(usable, values.map((value, index) => {
      const column = visible[index];
      const colWidth = widths[column?.id ?? ''] ?? 0;
      return cell(value.text, colWidth, value.style ?? 'plain', value.align ?? 'start');
    }));

  const headerCells = visible.map((column) => ({
    text: translate(column.headerKey),
    style: 'strong' as const,
  }));
  const ruleCells = visible.map((column) => ({
    text: '─'.repeat(widths[column.id] ?? 0),
    style: 'muted' as const,
  }));
  const bodyRows = rows.map((dataRow) =>
    visible.map((column) => {
      const value = dataRow.cells[column.id];
      return {
        text: value === null || value === undefined ? '—' : String(value),
        align: (column.type === 'number' ? 'end' : 'start') as 'end' | 'start',
      };
    }),
  );

  const rowsOut: RowDatum[] = [
    renderRow(headerCells),
    renderRow(ruleCells),
    ...bodyRows.map(renderRow),
  ];

  return Object.freeze({
    kind: 'table' as const,
    borderStyle: 'plain',
    rows: Object.freeze(rowsOut),
    width,
    height: rowsOut.length + 2,
  });
}

// ---------------------------------------------------------------------------------- dialog

export interface DialogInput {
  readonly title: string;
  /** A single body string, wrapped to the interior width. */
  readonly message: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly intent?: Intent;
}

/**
 * A modal dialog as a box description.
 *
 * The frame border and title take the dialog's intent tone, so a destructive confirm and a plain
 * notice read differently at a glance; the action row spells the choices out as bracketed buttons
 * with confirm right-aligned (a terminal has no hover). Returns the same neutral box shape as the
 * other primitives — no modal stack, no focus trap, no backend assumption.
 */
export function describeDialog(
  input: DialogInput,
  width: number,
  height: number,
  tokens: RendererTokens,
): BoxDescription {
  const inner = interior(width);
  const tone = intentStyle(input.intent ?? 'neutral');
  const belowPadded = wrap(input.message, inner).map((text) => line(inner, text));

  const actions: string[] = [];
  if (input.confirmLabel !== undefined) actions.push(`[ ${input.confirmLabel} ]`);
  if (input.cancelLabel !== undefined) actions.push(`[ ${input.cancelLabel} ]`);
  const actionText = actions.reverse().join('  ');
  const actionRows =
    actionText.length === 0 ? [] : [line(inner, pad(actionText, inner, 'end'), tone)];

  const rowsOut: RowDatum[] = [...belowPadded, ...actionRows];
  return Object.freeze({
    kind: 'dialog' as const,
    title: input.title,
    borderStyle: tone,
    rows: Object.freeze(rowsOut),
    width,
    height: Math.min(height, rowsOut.length + 2),
  });
}

// -------------------------------------------------------------------------- error/degraded

export interface ErrorStateDatum {
  /** Title a surface should render. */
  readonly title: string;
  /** Customer-safe body copy. */
  readonly description: string;
  readonly supportId: string | null;
  readonly retryable: boolean;
  /** True when this is a degraded-service failure rather than a hard error. */
  readonly degraded: boolean;
}

/**
 * The Error/Degraded state renderer.
 *
 * Reuses `@ottili/foundation-core/errors` `describeError` so the terminal says exactly what the
 * web surface says — same title, same customer-safe message, same retry/session semantics. A
 * degraded-service failure (whose `FOUNDATION_SERVICE_DEGRADED` title is "Running in limited
 * mode") renders as the `degraded` kind with a warning tone; everything else renders as `error`
 * with a danger tone — so the two read differently without either guessing. Retryable failures
 * carry a `[ retry ]` action and a support id is surfaced as muted technical detail.
 */
export function describeErrorState(
  error: unknown,
  width: number,
  height: number,
  tokens: RendererTokens,
): BoxDescription {
  const presentation = describeError(error);
  const degraded = presentation.title === 'Running in limited mode';
  const inner = interior(width);
  const tone = intentStyle(degraded ? 'warning' : 'danger');
  const rowsOut: RowDatum[] = wrap(presentation.description, inner).map((text) => line(inner, text));
  if (presentation.supportId !== null) {
    rowsOut.push(line(inner, truncate(`ref ${presentation.supportId}`, inner), 'muted'));
  }
  if (presentation.retryable) {
    rowsOut.push(line(inner, '[ retry ]', tone));
  }

  return Object.freeze({
    kind: degraded ? ('degraded' as const) : ('error' as const),
    title: presentation.title,
    borderStyle: tone,
    rows: Object.freeze(rowsOut),
    width,
    height: Math.min(height, rowsOut.length + 2),
  });
}
