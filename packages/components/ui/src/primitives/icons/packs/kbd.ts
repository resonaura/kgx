/* SPDX-License-Identifier: Apache-2.0. */
import type { IconifyIconData, IconPackOptions, IconProvider, ResolvedIcon } from '../types.js';

/**
 * Library-agnostic fallback geometry for esoteric keyboard keycap glyphs that are not
 * part of standard semantic icon sets (Shift, Option, Enter, Delete, Escape, Tab, etc.).
 * Providers may override any key via `kbd-<keyName>`.
 */
const KBD_FALLBACK_ICONS: Readonly<Record<string, IconifyIconData>> = {
  shift: {
    width: 24,
    height: 24,
    body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M9 18v-6H5l7-7 7 7h-4v6H9Z"/>',
  },
  option: {
    width: 24,
    height: 24,
    body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3 5h6l6 14h6M14 5h7"/>',
  },
  alt: {
    width: 24,
    height: 24,
    body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3 5h6l6 14h6M14 5h7"/>',
  },
  enter: {
    width: 24,
    height: 24,
    body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M9 10l-5 5 5 5M20 4v7a4 4 0 0 1-4 4H4"/>',
  },
  delete: {
    width: 24,
    height: 24,
    body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M10 5a2 2 0 0 0-1.344.519l-6.328 5.74a1 1 0 0 0 0 1.481l6.328 5.741A2 2 0 0 0 10 19h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Zm2 4 6 6m0-6-6 6"/>',
  },
  escape: {
    width: 24,
    height: 24,
    body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M2 8V2h6M2 2l10 10M12 2a10 10 0 1 1-10 10"/>',
  },
  tab: {
    width: 24,
    height: 24,
    body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3 12h14m-6-6 6 6-6 6M21 5v14"/>',
  },
  capslock: {
    width: 24,
    height: 24,
    body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M9 15v-3H5l7-7 7 7h-4v3H9Zm0 4h6"/>',
  },
  pageup: {
    width: 24,
    height: 24,
    body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="m17 11-5-5-5 5m10 7-5-5-5 5"/>',
  },
  pagedown: {
    width: 24,
    height: 24,
    body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="m7 6 5 5 5-5M7 13l5 5 5-5"/>',
  },
  home: {
    width: 24,
    height: 24,
    body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M7 17V7h10M7 7l10 10"/>',
  },
  end: {
    width: 24,
    height: 24,
    body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M17 7v10H7M7 7l10 10"/>',
  },
  space: {
    width: 24,
    height: 24,
    body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M22 17v1a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-1"/>',
  },
};

const KBD_SEMANTIC_MAP: Readonly<Record<string, string>> = {
  command: 'command',
  ctrl: 'chevron-up',
  win: 'layout-grid',
  up: 'arrow-up',
  down: 'arrow-down',
  left: 'arrow-left',
  right: 'arrow-right',
};

/** Resolves a keyboard keycap symbol through the active `IconProvider`, falling back to built-in vector geometry. */
export function resolveKbdIcon(
  keyName: string,
  provider: IconProvider,
  options?: IconPackOptions,
): ResolvedIcon | undefined {
  const custom = provider.resolve(`kbd-${keyName}`, options);
  if (custom) return custom;
  const semantic = KBD_SEMANTIC_MAP[keyName];
  if (semantic) {
    const resolved = provider.resolve(semantic, options);
    if (resolved) return resolved;
  }
  return KBD_FALLBACK_ICONS[keyName];
}
