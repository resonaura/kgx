export { defineComponentRecipe, slot } from './slots.js';
export type { ComponentRecipeSpec, IntentMap, SlotBinding, SlotValue } from './slots.js';
export { defineTheme, defineThemePreset, extendTheme } from './theme.js';
export type {
  Appearance,
  DensitySpec,
  FamilyGeometry,
  KgxTheme,
  MaterialContext,
  MaterialPolicy,
  MaterialSource,
  OverlayPolicy,
  PaletteSpec,
  ThemeLayer,
  ThemePreset,
  ThemeSelectionDefaults,
  ThemeSpec,
} from './theme.js';
export { ResolvedTheme } from './resolve.js';
export type { ResolvedComponent, SlotResolution, ThemeSelection } from './resolve.js';
export { resolveTheme, resolvePreset } from './cache.js';
export { defineTokens, mergeTokens, readToken } from './tokens.js';
export type {
  TokenAt,
  TokenLeaf,
  TokenPatch,
  TokenPath,
  TokenTree,
  WidenTokens,
} from './tokens.js';
