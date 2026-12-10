import type {
  MaterialIR,
  PersistentBarGlassConfig,
  SurfaceMaterial,
  ThemeDefinition,
  UiMotionSpec,
  UiTheme,
} from '@kazumigx/ir';
import type { ComponentRecipeSpec } from './slots.js';
import { deepFreeze, type TokenPatch, type TokenTree } from './tokens.js';

export type Appearance = 'light' | 'dark';

/** Palette: the existing OKLCH single-source definition minus geometry, which the family owns. */
export type PaletteSpec = Omit<ThemeDefinition, 'radii' | 'blur' | 'fontFamilies' | 'breakpoints'>;

/** Geometry and typography a family contributes to the derived `ThemePalette`. */
export type FamilyGeometry = Pick<
  ThemeDefinition,
  'radii' | 'blur' | 'fontFamilies' | 'breakpoints'
>;

/** Inputs a material factory may depend on. */
export interface MaterialContext {
  readonly ui: UiTheme;
  readonly appearance: Appearance;
  readonly reducedTransparency: boolean;
  /** The host's Liquid Glass settings, when the application supplies them. */
  readonly liquidGlass?: PersistentBarGlassConfig;
}

/**
 * A surface material: a static IR value, a material object, or a factory for materials that depend
 * on the resolved palette or accessibility state (Mizu's control glass is one). `null` = none.
 */
export type MaterialSource =
  | MaterialIR
  | SurfaceMaterial
  | null
  | ((context: MaterialContext) => MaterialIR | SurfaceMaterial | null);

/** Surface role → material. */
export type MaterialPolicy = Readonly<Record<string, MaterialSource>>;

export interface OverlayPolicy {
  /** Modal scrim, independent of appearance: a light theme may still use a dark scrim. */
  readonly scrim?: {
    readonly tint: readonly [number, number, number];
    readonly alpha: number;
    readonly blur?: number;
  } | null;
  readonly dim?: number;
  readonly interaction?: { readonly hover: number; readonly pressed: number };
}

export interface DensitySpec {
  /** Multiplies control heights, paddings, and gaps. */
  readonly scale: number;
  readonly minHitTarget?: number;
}

/** One composable layer of theme data. Themes, family variants, and presets all use it. */
export interface ThemeLayer<T extends TokenTree = TokenTree> {
  readonly tokens?: TokenPatch<T>;
  readonly geometry?: FamilyGeometry;
  readonly palettes?: Readonly<Record<string, PaletteSpec>>;
  readonly materials?: Readonly<Record<string, MaterialPolicy>>;
  readonly overlays?: Readonly<Record<string, OverlayPolicy>>;
  readonly density?: Readonly<Record<string, DensitySpec>>;
  readonly motion?: Readonly<Record<string, UiMotionSpec>>;
  readonly components?: Readonly<Record<string, ComponentRecipeSpec>>;
  readonly defaults?: ThemeSelectionDefaults;
}

export interface ThemeSelectionDefaults {
  readonly variant?: string;
  readonly palette?: string;
  readonly appearance?: Appearance;
  readonly material?: string;
  readonly overlay?: string;
  readonly density?: string;
}

export interface ThemeSpec<T extends TokenTree = TokenTree> extends ThemeLayer<T> {
  readonly id: string;
  readonly name?: string;
  /** Theme family; defaults to the id. Families group variants such as `classic-95`. */
  readonly family?: string;
  readonly extends?: KgxTheme | readonly KgxTheme[];
  /** Family variants (e.g. Classic 95/98/2000). Not to be confused with component variants. */
  readonly variants?: Readonly<Record<string, ThemeLayer<T>>>;
  /** Layers applied when accessibility preferences are active, after everything else. */
  readonly accessibility?: {
    readonly reducedTransparency?: ThemeLayer<T>;
    readonly highContrast?: ThemeLayer<T>;
  };
}

/** A defined theme. `T` is the full token tree, so token paths autocomplete per theme. */
export interface KgxTheme<T extends TokenTree = TokenTree> {
  readonly kind: 'kgx.theme';
  readonly id: string;
  readonly name: string;
  readonly family: string;
  readonly spec: ThemeSpec<T>;
  /** Parents first (left to right, depth first), then this theme. Each theme appears once. */
  readonly lineage: readonly KgxTheme[];
  /** Phantom marker carrying the token type. */
  readonly __tokens?: T;
}

function isThemeList(value: KgxTheme | readonly KgxTheme[]): value is readonly KgxTheme[] {
  return Array.isArray(value);
}

function parentsOf(value: KgxTheme | readonly KgxTheme[] | undefined): readonly KgxTheme[] {
  if (value === undefined) return [];
  return isThemeList(value) ? value : [value];
}

const THEME_ID = /^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)*$/;

function linearize(theme: KgxTheme, parents: readonly KgxTheme[]): KgxTheme[] {
  const out: KgxTheme[] = [];
  const byId = new Map<string, KgxTheme>();
  for (const parent of parents) {
    for (const ancestor of parent.lineage) {
      const seen = byId.get(ancestor.id);
      if (seen && seen !== ancestor) {
        throw new Error(
          `Theme "${theme.id}" inherits two different themes with id "${ancestor.id}"`,
        );
      }
      if (ancestor.id === theme.id)
        throw new Error(`Theme inheritance cycle through "${theme.id}"`);
      if (!seen) {
        byId.set(ancestor.id, ancestor);
        out.push(ancestor);
      }
    }
  }
  out.push(theme);
  return out;
}

function createTheme<T extends TokenTree>(spec: ThemeSpec<T>): KgxTheme<T> {
  if (!THEME_ID.test(spec.id))
    throw new Error(
      `Theme id "${spec.id}" must be lowercase kebab-case, optionally dot-namespaced`,
    );
  const parents = parentsOf(spec.extends);
  const theme: { -readonly [K in keyof KgxTheme<T>]: KgxTheme<T>[K] } = {
    kind: 'kgx.theme',
    id: spec.id,
    name: spec.name ?? spec.id,
    family: spec.family ?? parents.at(-1)?.family ?? spec.id,
    spec: deepFreeze(spec),
    lineage: [],
  };
  theme.lineage = Object.freeze(linearize(theme, parents));
  return Object.freeze(theme);
}

/** Defines a theme. Third-party themes use exactly this API; there is no privileged registry. */
export function defineTheme<T extends TokenTree = TokenTree>(
  spec: ThemeSpec<T> & { readonly tokens?: T },
): KgxTheme<T> {
  return createTheme(spec);
}

/** Extends one theme with a typed token patch; the result keeps the parent's token type. */
export function extendTheme<T extends TokenTree>(
  parent: KgxTheme<T>,
  spec: Omit<ThemeSpec<T>, 'extends'>,
): KgxTheme<T> {
  return createTheme<T>({ ...spec, extends: parent });
}

/** A named, discoverable selection over a theme's independent dimensions (e.g. Aero Dark). */
export interface ThemePreset {
  readonly kind: 'kgx.theme-preset';
  readonly id: string;
  readonly name: string;
  readonly theme: KgxTheme;
  readonly selection: ThemeSelectionDefaults;
}

export function defineThemePreset(preset: Omit<ThemePreset, 'kind'>): ThemePreset {
  return Object.freeze({ kind: 'kgx.theme-preset', ...preset });
}
