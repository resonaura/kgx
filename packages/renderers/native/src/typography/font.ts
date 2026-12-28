/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ThemePalette, TypographyStyle } from '@kgx/ir';

const HOST_PLATFORM = (globalThis as { readonly process?: { readonly platform?: string } }).process
  ?.platform;
const MONO_FONTS: Readonly<Record<string, string>> = {
  darwin: 'Menlo',
  linux: 'DejaVu Sans Mono',
  win32: 'Consolas',
};
/** Where there is no system to ask, as in a browser, the engine has a font of its own. */
const NATIVE_MONO_FONT = MONO_FONTS[HOST_PLATFORM ?? ''] ?? '.ZedMono';

const GENERIC_CSS = new Set([
  '-apple-system',
  'blinkmacsystemfont',
  'system-ui',
  'sans-serif',
  'serif',
  'monospace',
  'cursive',
  'fantasy',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'ui-rounded',
  'emoji',
  'math',
  'fangsong',
]);
const GENERIC_SANS = new Set([...GENERIC_CSS, 'sf pro display', 'sf pro text', 'segoe ui']);
const GENERIC_MONO = new Set(['sf mono', 'ui-monospace', 'menlo', 'consolas', 'monospace']);

const MAX_FONT_CACHE = 256;
const fontStackCache = new Map<string, string | undefined>();
const parsedStackCache = new Map<string, readonly string[]>();

function parseStack(stack: string | undefined): readonly string[] {
  if (!stack) return [];
  const cached = parsedStackCache.get(stack);
  if (cached !== undefined) return cached;
  const parsed = stack
    .split(',')
    .map((part) => part.trim().replace(/^["']|["']$/g, ''))
    .filter((part) => part.length > 0);
  if (parsedStackCache.size >= MAX_FONT_CACHE) parsedStackCache.clear();
  parsedStackCache.set(stack, parsed);
  return parsed;
}

function concreteOf(names: readonly string[], skip: ReadonlySet<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of names) {
    const key = name.toLowerCase();
    if (skip.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function joinUnique(primary: readonly string[], fallbacks: readonly string[]): string | undefined {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of [...primary, ...fallbacks]) {
    const key = name.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.length > 0 ? out.join(', ') : undefined;
}

export function resolveKgxFontFamily(
  token: TypographyStyle['fontFamily'],
  explicitName: string | undefined,
  renderedFamily: string | undefined,
  themeFonts?: ThemePalette['fontFamilies'],
): string | undefined {
  if (!token && !explicitName && !renderedFamily) return undefined;
  const cacheKey = `${token ?? ''}\0${explicitName ?? ''}\0${renderedFamily ?? ''}\0${themeFonts?.sans ?? ''}\0${themeFonts?.emoji ?? ''}`;
  if (fontStackCache.has(cacheKey)) return fontStackCache.get(cacheKey);
  const resolved = computeKgxFontFamily(token, explicitName, renderedFamily, themeFonts);
  if (fontStackCache.size >= MAX_FONT_CACHE) fontStackCache.clear();
  fontStackCache.set(cacheKey, resolved);
  return resolved;
}

function computeKgxFontFamily(
  token: TypographyStyle['fontFamily'],
  explicitName: string | undefined,
  renderedFamily: string | undefined,
  themeFonts?: ThemePalette['fontFamilies'],
): string | undefined {
  const themeFallbacks = concreteOf(
    [...parseStack(themeFonts?.sans), ...parseStack(themeFonts?.emoji)],
    GENERIC_SANS,
  );
  const explicit = concreteOf(parseStack(explicitName), GENERIC_CSS);
  if (explicit.length > 0) {
    if (token === 'emoji') {
      const emojiChain = concreteOf(parseStack(themeFonts?.emoji), GENERIC_CSS);
      return joinUnique(explicit, [...emojiChain, ...themeFallbacks]);
    }
    return joinUnique(explicit, themeFallbacks);
  }

  const parsed = parseStack(renderedFamily);
  if (token === 'emoji') {
    const emojiChain = concreteOf(
      parsed.length > 0 ? parsed : parseStack(themeFonts?.emoji),
      GENERIC_CSS,
    );
    return joinUnique(emojiChain.length > 0 ? emojiChain : ['Yuzu Color Emoji'], themeFallbacks);
  }

  if (token === 'mono') {
    const first = parsed[0];
    const concrete = concreteOf(parsed, GENERIC_CSS);
    if (first && !GENERIC_MONO.has(first.toLowerCase())) {
      return joinUnique(concrete, themeFallbacks);
    }
    return joinUnique([NATIVE_MONO_FONT], [...concrete, ...themeFallbacks]);
  }

  if (token === 'sans' || token === 'display') {
    const concrete = concreteOf(parsed, GENERIC_SANS);
    return concrete.length > 0 ? joinUnique(concrete, themeFallbacks) : undefined;
  }

  if (parsed.length === 0) return undefined;
  const first = parsed[0];
  if (first && GENERIC_SANS.has(first.toLowerCase())) return undefined;
  if (first && GENERIC_MONO.has(first.toLowerCase())) {
    return joinUnique([NATIVE_MONO_FONT], [...concreteOf(parsed, GENERIC_CSS), ...themeFallbacks]);
  }
  return joinUnique(concreteOf(parsed, GENERIC_CSS), themeFallbacks);
}
