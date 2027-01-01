// @ottili/foundation-tui — subpath "./primitives"
//
// The terminal component set.
//
// These are not the DOM components made narrow. They render the *same semantics* — the state
// family, the grid model, the approval and diff and progress shapes — into lines, and they
// render nothing the terminal cannot honestly show: there is no shadow, no radius and no hover.
// A component that only exists in the DOM catalogue does not appear here, and the conformance
// gate compares this file's exports against the catalogue's `renderers` claim rather than taking
// the claim on trust.

import { orderedColumns, type ColumnDef, type Row } from '@ottili/foundation-design/grid';
import { presentState } from '@ottili/foundation-design/states';
import type { FeatureState } from '@ottili/foundation-contracts/renderer';
import { drawFrame, splitFrame, type Rect, type Screen, type Style } from './screen.js';
import { pad, stringWidth, truncate, wrap } from './text.js';

export const MODULE_ID = 'ottili.foundation.tui/primitives' as const;

export type Translate = (key: string) => string;

const INTENT_STYLE: Readonly<Record<string, Style>> = Object.freeze({
  neutral: 'plain',
  informative: 'informative',
  success: 'success',
  warning: 'warning',
  danger: 'danger',
});

export interface NavItem {
  readonly id: string;
  readonly labelKey: string;
  readonly current?: boolean;
  readonly badge?: string;
  readonly groupKey?: string;
}

/** The navigation column. Groups become headings; the current item is marked with a caret. */
export function renderNavigation(
  screen: Screen,
  rect: Rect,
  items: readonly NavItem[],
  translate: Translate,
): void {
  drawFrame(screen, rect, translate('foundation.navigation.primary'));
  let y = rect.y + 1;
  let group: string | undefined;
  for (const item of items) {
    if (y >= rect.y + rect.height - 1) break;
    if (item.groupKey !== undefined && item.groupKey !== group) {
      group = item.groupKey;
      screen.write(rect.x + 1, y, pad(translate(group).toUpperCase(), rect.width - 2), 'muted');
      y += 1;
      if (y >= rect.y + rect.height - 1) break;
    }
    const marker = item.current === true ? '›' : ' ';
    const badge = item.badge === undefined ? '' : ` ${item.badge}`;
    screen.write(
      rect.x + 1,
      y,
      pad(
        `${marker} ${truncate(translate(item.labelKey), rect.width - 4 - stringWidth(badge))}${badge}`,
        rect.width - 2,
      ),
      item.current === true ? 'strong' : 'plain',
    );
    y += 1;
  }
}

/**
 * The state family, in text.
 *
 * Same presentation object the DOM renderer uses, so the severity, the offered action and the
 * technical detail are identical. A terminal that decided a permission denial was retryable
 * would be a second product decision made by whoever wrote the terminal.
 */
export function renderState(
  screen: Screen,
  rect: Rect,
  state: FeatureState,
  translate: Translate,
): void {
  const presentation = presentState(state);
  const style = INTENT_STYLE[presentation.intent] ?? 'plain';
  drawFrame(screen, rect, translate(presentation.titleKey), style);
  const width = rect.width - 4;
  let y = rect.y + 2;
  for (const line of wrap(translate(presentation.bodyKey), width)) {
    if (y >= rect.y + rect.height - 2) break;
    screen.write(rect.x + 2, y, line, 'plain');
    y += 1;
  }
  if (presentation.detail !== null && y < rect.y + rect.height - 2) {
    screen.write(rect.x + 2, y + 1, truncate(presentation.detail, width), 'muted');
    y += 2;
  }
  if (presentation.action !== null && y < rect.y + rect.height - 1) {
    screen.write(
      rect.x + 2,
      y + 1,
      `[ ${translate(`foundation.action.${presentation.action}`)} ]`,
      style,
    );
  }
}

export interface TableRender {
  readonly lines: readonly string[];
  readonly widths: Readonly<Record<string, number>>;
}

/**
 * A table, laid out to a cell budget.
 *
 * Columns keep their declared proportions until one would fall below its minimum, at which point
 * the narrowest columns are dropped from the right — the same decision the DOM grid makes when
 * it hides columns, taken from the same `ColumnDef.minWidth`. Squeezing every column instead
 * produces eight columns of three characters, which is a table nobody can read rather than six
 * columns someone can.
 */
export function renderTable(
  columns: readonly ColumnDef[],
  rows: readonly Row[],
  budget: number,
  translate: Translate,
): TableRender {
  const gap = 1;
  let visible = orderedColumns(columns).slice();
  const fits = (): boolean =>
    visible.reduce((sum, column) => sum + Math.max(column.minWidth, 0), 0) +
      gap * Math.max(0, visible.length - 1) <=
    budget;
  while (visible.length > 1 && !fits()) visible = visible.slice(0, -1);

  const totalDeclared = visible.reduce((sum, column) => sum + column.width, 0) || 1;
  const usable = Math.max(0, budget - gap * Math.max(0, visible.length - 1));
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

  const header = visible
    .map((column) => pad(translate(column.headerKey), widths[column.id] ?? 0))
    .join(' ');
  const rule = visible.map((column) => '─'.repeat(widths[column.id] ?? 0)).join(' ');
  const body = rows.map((row) =>
    visible
      .map((column) => {
        const value = row.cells[column.id];
        const text = value === null || value === undefined ? '—' : String(value);
        return pad(text, widths[column.id] ?? 0, column.type === 'number' ? 'end' : 'start');
      })
      .join(' '),
  );
  return Object.freeze({
    lines: Object.freeze([header, rule, ...body]),
    widths: Object.freeze(widths),
  });
}

/** A determinate or indeterminate progress bar. */
export function renderProgress(width: number, value: number | null, label: string): string {
  const barWidth = Math.max(4, width - stringWidth(label) - 8);
  if (value === null) {
    return `${label} [${'·'.repeat(barWidth)}] …`;
  }
  const clamped = Math.min(100, Math.max(0, value));
  const filled = Math.round((clamped / 100) * barWidth);
  return `${label} [${'█'.repeat(filled)}${'░'.repeat(barWidth - filled)}] ${String(clamped).padStart(3)}%`;
}

export interface FormFieldRender {
  readonly labelKey: string;
  readonly value: string;
  readonly required?: boolean;
  readonly errorKey?: string;
  readonly readOnly?: boolean;
}

/** A form, one field per two lines, with errors under the field they belong to. */
export function renderForm(
  fields: readonly FormFieldRender[],
  width: number,
  translate: Translate,
): readonly string[] {
  const lines: string[] = [];
  for (const field of fields) {
    const marker = field.required === true ? ' *' : '';
    const suffix =
      field.readOnly === true ? `  (${translate('foundation.state.read_only.title')})` : '';
    lines.push(truncate(`${translate(field.labelKey)}${marker}${suffix}`, width));
    lines.push(truncate(`  ${field.value === '' ? '—' : field.value}`, width));
    if (field.errorKey !== undefined)
      lines.push(truncate(`  ! ${translate(field.errorKey)}`, width));
  }
  return Object.freeze(lines);
}

export type DiffKind = 'context' | 'added' | 'removed' | 'header';

export interface DiffLine {
  readonly kind: DiffKind;
  readonly text: string;
}

/**
 * A unified diff.
 *
 * The marker column is `+`, `-` or a space — never colour alone. A terminal without colour, a
 * screen reader reading terminal output and a log file copied into a ticket all keep the meaning,
 * which colour-only rendering loses at the first paste.
 */
export function renderDiff(
  lines: readonly DiffLine[],
  width: number,
): readonly { readonly text: string; readonly style: Style }[] {
  return Object.freeze(
    lines.map((line) => {
      const marker =
        line.kind === 'added'
          ? '+'
          : line.kind === 'removed'
            ? '-'
            : line.kind === 'header'
              ? '@'
              : ' ';
      const style: Style =
        line.kind === 'added'
          ? 'success'
          : line.kind === 'removed'
            ? 'danger'
            : line.kind === 'header'
              ? 'muted'
              : 'plain';
      return Object.freeze({ text: truncate(`${marker} ${line.text}`, width), style });
    }),
  );
}

export interface ApprovalRender {
  readonly titleKey?: string;
  readonly title: string;
  readonly requester: string;
  readonly amount?: string;
  readonly status: 'pending' | 'approved' | 'rejected';
}

/** An approval item, with the decision spelled out rather than implied by a colour. */
export function renderApproval(
  item: ApprovalRender,
  width: number,
  translate: Translate,
): readonly string[] {
  const status = translate(`foundation.status.${item.status}`);
  const head = truncate(item.title, width - stringWidth(status) - 3);
  return Object.freeze([
    `${pad(head, width - stringWidth(status) - 1)} ${status}`,
    truncate(`  ${item.requester}${item.amount === undefined ? '' : ` · ${item.amount}`}`, width),
  ]);
}

export interface ShellRender {
  readonly navigation: readonly NavItem[];
  readonly title: string;
  readonly body: readonly { readonly text: string; readonly style?: Style }[];
  readonly statusLeft: string;
  readonly statusRight: string;
}

/**
 * The whole frame.
 *
 * `splitFrame` decides whether the navigation column fits; below the threshold it is dropped and
 * the status line says how to reach it. That is the terminal's narrow breakpoint, and it is the
 * same decision the stylesheet makes at 720 pixels.
 */
export function renderShell(screen: Screen, render: ShellRender, translate: Translate): void {
  screen.clear();
  const layout = splitFrame(screen.columns, screen.rows);
  if (layout.sidebar !== null)
    renderNavigation(screen, layout.sidebar, render.navigation, translate);
  drawFrame(screen, layout.main, render.title);
  let y = layout.main.y + 1;
  for (const line of render.body) {
    if (y >= layout.main.y + layout.main.height - 1) break;
    screen.write(
      layout.main.x + 1,
      y,
      truncate(line.text, layout.main.width - 2),
      line.style ?? 'plain',
    );
    y += 1;
  }
  const right = truncate(
    render.statusRight,
    Math.max(0, screen.columns - stringWidth(render.statusLeft) - 1),
  );
  screen.write(
    layout.status.x,
    layout.status.y,
    pad(render.statusLeft, screen.columns - stringWidth(right)),
    'muted',
  );
  screen.write(screen.columns - stringWidth(right), layout.status.y, right, 'muted');
}

// ---------------------------------------------------------------------- the rest of the set
//
// Each of these exists because the catalogue claims a terminal renderer for the component it
// draws, and the design gate compares the claim against `docs/design/renderer-coverage.v1.json`
// and against this module's exports. A component with no function here loses its `tui` claim
// rather than keeping an aspirational one.

/** A breadcrumb trail. The separator is a character, not a chevron glyph a font may lack. */
export function renderBreadcrumbs(trail: readonly string[], width: number): string {
  return truncate(trail.join(' / '), width);
}

/** A tab strip. The active tab is bracketed, because a terminal has no underline to rely on. */
export function renderTabs(
  tabs: readonly { readonly id: string; readonly labelKey: string; readonly disabled?: boolean }[],
  activeId: string,
  width: number,
  translate: Translate,
): string {
  const parts = tabs.map((tab) => {
    const label = translate(tab.labelKey);
    if (tab.disabled === true) return `(${label})`;
    return tab.id === activeId ? `[${label}]` : ` ${label} `;
  });
  return truncate(parts.join(' '), width);
}

export interface ListEntry {
  readonly primary: string;
  readonly secondary?: string;
  readonly trailing?: string;
  readonly selected?: boolean;
}

/**
 * A list.
 *
 * The selection marker is a character in the first column rather than a colour, so a selection
 * survives a pipe into a file. The trailing value is right-aligned against the same budget the
 * table uses, so a list and a table of the same data line up.
 */
export function renderList(entries: readonly ListEntry[], width: number): readonly string[] {
  return Object.freeze(
    entries.flatMap((entry) => {
      const trailing = entry.trailing ?? '';
      const head = `${entry.selected === true ? '›' : ' '} ${entry.primary}`;
      const lines = [`${pad(head, width - stringWidth(trailing) - 1)} ${trailing}`];
      if (entry.secondary !== undefined) lines.push(truncate(`    ${entry.secondary}`, width));
      return lines;
    }),
  );
}

export interface TimelineEntry {
  readonly timestamp: string;
  readonly title: string;
  readonly detail?: string;
}

/** A timeline. The rail is two characters wide so a wrapped detail still lines up under it. */
export function renderTimeline(
  entries: readonly TimelineEntry[],
  width: number,
): readonly string[] {
  return Object.freeze(
    entries.flatMap((entry) => {
      const lines = [truncate(`• ${entry.timestamp}  ${entry.title}`, width)];
      if (entry.detail !== undefined) {
        for (const line of wrap(entry.detail, Math.max(1, width - 4))) lines.push(`  ${line}`);
      }
      return lines;
    }),
  );
}

/** A definition list. Terms are padded to a common width so the values form a column. */
export function renderDefinitionList(
  entries: readonly { readonly term: string; readonly value: string }[],
  width: number,
): readonly string[] {
  const termWidth = Math.min(
    Math.max(0, Math.floor(width / 3)),
    entries.reduce((max, entry) => Math.max(max, stringWidth(entry.term)), 0),
  );
  return Object.freeze(
    entries.map((entry) => truncate(`${pad(entry.term, termWidth)}  ${entry.value}`, width)),
  );
}

/**
 * A status, as text and a marker.
 *
 * The marker is a character, never a colour on its own: the same rule the DOM status pill
 * follows, and the reason a terminal without colour still says what the status is.
 */
export function renderStatus(
  status: string,
  translate: Translate,
): { readonly text: string; readonly style: Style } {
  const intent =
    status === 'healthy' || status === 'approved' || status === 'succeeded'
      ? 'success'
      : status === 'warning' || status === 'pending' || status === 'paused'
        ? 'warning'
        : status === 'critical' ||
            status === 'failed' ||
            status === 'rejected' ||
            status === 'overdue'
          ? 'danger'
          : status === 'running' || status === 'informative'
            ? 'informative'
            : 'neutral';
  const marker =
    intent === 'success' ? '+' : intent === 'warning' ? '!' : intent === 'danger' ? 'x' : '·';
  return Object.freeze({
    text: `${marker} ${translate(`foundation.status.${status}`)}`,
    style: (INTENT_STYLE[intent] ?? 'plain') as Style,
  });
}

/**
 * A stream tail with its gap notice.
 *
 * The notice is rendered above the lines, not appended: someone reading a log scrolled to the
 * bottom needs to know the gap is behind them before they draw a conclusion from what they see.
 */
export function renderStream(
  lines: readonly string[],
  gapNotice: string | null,
  rows: number,
  width: number,
): readonly { readonly text: string; readonly style: Style }[] {
  const out: { text: string; style: Style }[] = [];
  if (gapNotice !== null) out.push({ text: truncate(gapNotice, width), style: 'warning' });
  for (const line of lines.slice(Math.max(0, lines.length - (rows - out.length)))) {
    out.push({ text: truncate(line, width), style: 'plain' });
  }
  return Object.freeze(out);
}

/** A single-line input with a caret. Read-only inputs show no caret, which is the whole signal. */
export function renderInput(
  value: string,
  width: number,
  { readOnly = false, placeholder = '' } = {},
): string {
  const shown = value.length === 0 ? placeholder : value;
  const caret = readOnly ? '' : '▌';
  return truncate(`> ${shown}${caret}`, width);
}
