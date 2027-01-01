// @ottili/foundation-tui — subpath "./tokens"
//
// The renderer-neutral token layer.
//
// Chapter 53 wants the web renderer and the terminal renderer to share one source of truth for
// colour, spacing and intent semantics. That source lives in `@ottili/foundation-design`
// (`PLATFORM_TOKENS` + `resolveTheme`): the platform token set and the resolved theme are the
// plain, renderer-neutral values — no CSS custom properties, no DOM, no terminal library ever
// appears here. This module is a *typed projection* of that one source, not a second copy of it,
// so a foundation-ui consumer (whose `theme.ts` maps the same `ResolvedTheme` to custom
// properties) and a foundation-tui consumer (which wants hex colours and a spacing scale) cannot
// drift from each other.
//
// Nothing here mentions a specific terminal backend. The layer answers "what semantic colour,
// what spacing, what intent tone" in plain values; turning those into ANSI escapes for a specific
// terminal library is the adapter's job, and it is deliberately not this module's.

import {
  DEFAULT_APPEARANCE,
  PLATFORM_TOKENS,
  resolveTheme,
  type ResolvedTheme,
} from '@ottili/foundation-design';
import type { Intent } from '@ottili/foundation-contracts/renderer';

export const MODULE_ID = 'ottili.foundation.tui/tokens' as const;

/** The semantic colour roles a renderer can consume as concrete hex values. */
export interface RendererColorRoles {
  /** The app canvas background. */
  readonly canvas: string;
  /** The raised surface a dialog or card sits on. */
  readonly surface: string;
  /** The primary text colour. */
  readonly text: string;
  /** The muted text colour for supportive copy. */
  readonly muted: string;
  /** The default border colour. */
  readonly border: string;
}

/** The semantic spacing scale, in px, projected from the platform's space tokens. */
export interface RendererSpacing {
  /** `space.hair` — the smallest separation (a label inside a compact control). */
  readonly hair: number;
  /** `space.base` — the default gutter between related elements. */
  readonly base: number;
  /** `space.row` — the vertical rhythm for stacked list/table rows. */
  readonly row: number;
  /** `space.gutter` — the page-level gutter between distinct regions. */
  readonly gutter: number;
}

/** Plain, renderer-neutral tokens derived from one resolved Foundation theme. */
export interface RendererTokens {
  /** Concrete semantic colour values. */
  readonly colors: RendererColorRoles;
  /** Each intent mapped to the accent colour the tone should render with. */
  readonly intentColors: Readonly<Record<Intent, string>>;
  /** Plain spacing values, in px. */
  readonly spacing: RendererSpacing;
}

const MUTED_TEXT = 'color.text.muted';
const PRIMARY_TEXT = 'color.text.primary';

/** A token that must exist for the projection to be meaningful. */
function colorToken(resolved: ResolvedTheme, token: string): string {
  const value = resolved.colors[token];
  if (value === undefined)
    throw new Error(`${MODULE_ID}: resolved theme is missing colour token "${token}"`);
  return value;
}

function dimensionToken(resolved: ResolvedTheme, token: string): number {
  const value = resolved.dimensions[token];
  if (value === undefined)
    throw new Error(`${MODULE_ID}: resolved theme is missing dimension token "${token}"`);
  return value;
}

const INTENT_COLOR: Readonly<Record<Intent, string>> = Object.freeze({
  neutral: 'color.text.primary',
  informative: 'color.text.informative',
  success: 'color.text.success',
  warning: 'color.text.warning',
  danger: 'color.text.danger',
});

/**
 * Project a resolved Foundation theme into the renderer-neutral token layer.
 *
 * Resolves the platform theme by default so a bare import already yields the canonical values —
 * the same defaults foundation-ui's `theme.ts` consumes — and accepts a caller-supplied
 * `ResolvedTheme` so a tenant re-seed or another appearance can be projected without re-deriving
 * the platform set here.
 */
export function resolveRendererTokens(
  resolved: ResolvedTheme = resolveTheme(PLATFORM_TOKENS, 'ottili', DEFAULT_APPEARANCE),
): RendererTokens {
  const colors: RendererColorRoles = Object.freeze({
    canvas: colorToken(resolved, 'color.surface.canvas'),
    surface: colorToken(resolved, 'color.surface.raised'),
    text: colorToken(resolved, PRIMARY_TEXT),
    muted: colorToken(resolved, MUTED_TEXT),
    border: colorToken(resolved, 'color.border.default'),
  });

  const intentColors: Record<Intent, string> = {
    neutral: colors.text,
    informative: colorToken(resolved, INTENT_COLOR.informative),
    success: colorToken(resolved, INTENT_COLOR.success),
    warning: colorToken(resolved, INTENT_COLOR.warning),
    danger: colorToken(resolved, INTENT_COLOR.danger),
  };

  return Object.freeze({
    colors: Object.freeze(colors),
    intentColors: Object.freeze(intentColors),
    spacing: Object.freeze({
      hair: dimensionToken(resolved, 'space.hair'),
      base: dimensionToken(resolved, 'space.base'),
      row: dimensionToken(resolved, 'space.row'),
      gutter: dimensionToken(resolved, 'space.gutter'),
    }),
  });
}
