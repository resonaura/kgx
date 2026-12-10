import { ResolvedTheme, type ThemeSelection } from './resolve.js';
import type { KgxTheme, ThemePreset } from './theme.js';
import type { TokenTree } from './tokens.js';

const MAX_SELECTIONS_PER_THEME = 32;
const caches = new WeakMap<KgxTheme, Map<string, unknown>>();

function isResolvedFor<T extends TokenTree>(
  value: unknown,
  theme: KgxTheme<T>,
): value is ResolvedTheme<T> {
  return value instanceof ResolvedTheme && value.theme === theme;
}

/**
 * Resolves a theme for a selection. Results are cached per theme object (weakly, so unused
 * themes are collected) and per selection, bounded to the most recent 32 selections. Selections
 * carrying a scoped `overrides` layer are not cached because layers are compared by identity.
 */
export function resolveTheme<T extends TokenTree>(
  theme: KgxTheme<T>,
  selection: ThemeSelection = {},
): ResolvedTheme<T> {
  if (selection.overrides) return new ResolvedTheme(theme, selection);
  const key = JSON.stringify(selection, Object.keys(selection).sort());
  let cache = caches.get(theme);
  if (!cache) {
    cache = new Map();
    caches.set(theme, cache);
  }
  const hit = cache.get(key);
  if (isResolvedFor(hit, theme)) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const resolved = new ResolvedTheme(theme, selection);
  cache.set(key, resolved);
  if (cache.size > MAX_SELECTIONS_PER_THEME) cache.delete(cache.keys().next().value ?? key);
  return resolved;
}

export function resolvePreset(preset: ThemePreset, selection: ThemeSelection = {}): ResolvedTheme {
  return resolveTheme(preset.theme, { ...preset.selection, ...selection });
}
