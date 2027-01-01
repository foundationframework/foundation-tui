// @ottili/foundation-tui — subpath "."
//
// The terminal renderer for the Ottili Foundation design system (workstream E).
//
// It shares the semantics — the state family, the grid model, the message catalogue — with the
// DOM renderer through `@ottili/foundation-design`, and shares nothing else. There is no React
// here, no DOM, and no component that exists because the web has one.

export const FOUNDATION_PACKAGE_ID = '@ottili/foundation-tui' as const;
export const FOUNDATION_PACKAGE_VERSION = '3.0.0-alpha.1' as const;
export const FOUNDATION_RUNTIME_SUPPORT = ['-', 'N', '-', 'T'] as const;
export const MODULE_ID = 'ottili.foundation.tui/index' as const;

/** The renderer revision the conformance measurements bind to. */
export const RENDERER_REVISION = 'tui-3.0.0-alpha.1' as const;

export { codePointWidth, pad, sanitizeTerminalText, stringWidth, truncate, wrap } from './text.js';
export { Screen, drawFrame, splitFrame } from './screen.js';
export type { Cell, Rect, Style } from './screen.js';
export { decodeAll, decodeKey } from './input.js';
export type { DecodedKey } from './input.js';
export { LineStream } from './stream.js';
export type { StreamStats } from './stream.js';
export {
  renderApproval,
  renderBreadcrumbs,
  renderDefinitionList,
  renderDiff,
  renderForm,
  renderInput,
  renderList,
  renderNavigation,
  renderProgress,
  renderShell,
  renderState,
  renderStatus,
  renderStream,
  renderTable,
  renderTabs,
  renderTimeline,
} from './primitives.js';
export type {
  ApprovalRender,
  DiffKind,
  DiffLine,
  FormFieldRender,
  ListEntry,
  NavItem,
  ShellRender,
  TableRender,
  TimelineEntry,
  Translate,
} from './primitives.js';

export { resolveRendererTokens } from './tokens.js';
export type { RendererColorRoles, RendererSpacing, RendererTokens } from './tokens.js';

export {
  describeAppFrame,
  describeDialog,
  describeErrorState,
  describeTable,
  intentStyle,
} from './descriptions.js';
export type {
  AppFrameInput,
  BoxDescription,
  BoxKind,
  CellDatum,
  DialogInput,
  RowDatum,
} from './descriptions.js';
