/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostKeyEvent } from '@kgx/host';
import type { KeyStyle } from '@kgx/ui';
import type { ShortcutCategoryMeta, ShortcutDefinition } from './types.js';

export const SHORTCUT_CATEGORIES: readonly ShortcutCategoryMeta[] = [
  { id: 'system', label: 'System & Desktop', icon: 'command' },
  { id: 'mission-control', label: 'Mission Control & Workspaces', icon: 'layout-grid' },
  { id: 'screenshots', label: 'Screenshots & Recording', icon: 'image' },
  { id: 'windows', label: 'Window Management', icon: 'columns' },
  { id: 'apps', label: 'App Shortcuts', icon: 'package' },
];

export const DEFAULT_SHORTCUTS: readonly ShortcutDefinition[] = [
  // System & Desktop
  {
    id: 'search',
    category: 'system',
    label: 'Show Spotlight Search',
    defaultAccelerator: 'super-space',
    alternateAccelerators: ['alt-space', 'xf86search'],
  },
  {
    id: 'lock',
    category: 'system',
    label: 'Lock Screen',
    defaultAccelerator: 'ctrl-super-q',
    alternateAccelerators: ['super-l', 'alt-l', 'xf86screensaver'],
    emergency: true,
  },
  {
    id: 'switch-app',
    category: 'system',
    label: 'App Switcher (Next)',
    defaultAccelerator: 'super-tab',
    alternateAccelerators: ['alt-tab'],
  },
  {
    id: 'switch-app-back',
    category: 'system',
    label: 'App Switcher (Previous)',
    defaultAccelerator: 'shift-super-tab',
    alternateAccelerators: ['alt-shift-tab'],
  },
  {
    id: 'force-quit',
    category: 'system',
    label: 'Force Quit Applications',
    defaultAccelerator: 'alt-super-escape',
    emergency: true,
  },
  {
    id: 'emoji-picker',
    category: 'system',
    label: 'Emoji & Symbols',
    defaultAccelerator: 'ctrl-super-space',
  },
  {
    id: 'input-back',
    category: 'system',
    label: 'Select the previous input source',
    defaultAccelerator: 'ctrl-space',
  },
  {
    id: 'input-next',
    category: 'system',
    label: 'Select the next input source',
    defaultAccelerator: 'ctrl-alt-space',
  },
  {
    id: 'clipboard-history',
    category: 'system',
    label: 'Clipboard History',
    defaultAccelerator: 'shift-super-v',
  },
  {
    id: 'voiceover',
    category: 'system',
    label: 'Turn VoiceOver On or Off',
    defaultAccelerator: 'super-f5',
    alternateAccelerators: ['alt-f5'],
  },
  {
    id: 'launchpad',
    category: 'system',
    label: 'Show Apps',
    defaultAccelerator: 'f4',
    alternateAccelerators: ['xf86launchb'],
  },
  {
    id: 'quit',
    category: 'system',
    label: 'Quit Active Application',
    defaultAccelerator: 'super-q',
  },

  // Mission Control & Workspaces
  {
    id: 'overview',
    category: 'mission-control',
    label: 'Mission Control',
    defaultAccelerator: 'ctrl-up',
    alternateAccelerators: ['f3', 'xf86launcha'],
  },
  {
    id: 'app-windows',
    category: 'mission-control',
    label: 'Application Windows',
    defaultAccelerator: 'ctrl-down',
  },
  {
    id: 'space-left',
    category: 'mission-control',
    label: 'Move Left a Space',
    defaultAccelerator: 'ctrl-left',
  },
  {
    id: 'space-right',
    category: 'mission-control',
    label: 'Move Right a Space',
    defaultAccelerator: 'ctrl-right',
  },
  {
    id: 'show-desktop',
    category: 'mission-control',
    label: 'Show Desktop',
    defaultAccelerator: 'f11',
    alternateAccelerators: ['alt-d'],
  },

  // Screenshots & Recording
  {
    id: 'capture-screen',
    category: 'screenshots',
    label: 'Save picture of screen as a file',
    defaultAccelerator: 'shift-super-3',
    alternateAccelerators: ['alt-shift-3'],
  },
  {
    id: 'capture-screen-clipboard',
    category: 'screenshots',
    label: 'Copy picture of screen to the clipboard',
    defaultAccelerator: 'ctrl-shift-super-3',
    alternateAccelerators: ['ctrl-alt-shift-3'],
  },
  {
    id: 'capture-selection',
    category: 'screenshots',
    label: 'Save picture of selected area as a file',
    defaultAccelerator: 'shift-super-4',
    alternateAccelerators: ['alt-shift-4'],
  },
  {
    id: 'capture-selection-clipboard',
    category: 'screenshots',
    label: 'Copy picture of selected area to the clipboard',
    defaultAccelerator: 'ctrl-shift-super-4',
    alternateAccelerators: ['ctrl-alt-shift-4'],
  },
  {
    id: 'capture-window-chord',
    category: 'screenshots',
    label: 'Toggle Window Capture Mode (chord)',
    defaultAccelerator: 'shift-super-4 space',
    alternateAccelerators: ['alt-shift-4 space'],
    trigger: 'chord',
  },
  {
    id: 'capture-hud',
    category: 'screenshots',
    label: 'Screenshot and recording options',
    defaultAccelerator: 'shift-super-5',
    alternateAccelerators: ['alt-shift-5'],
  },
  {
    id: 'capture-stop-recording',
    category: 'screenshots',
    label: 'Stop Screen Recording',
    defaultAccelerator: 'ctrl-super-escape',
    emergency: true,
  },

  // Window Management
  {
    id: 'left',
    category: 'windows',
    label: 'Tile Window to Left',
    defaultAccelerator: 'ctrl-super-left',
    alternateAccelerators: ['ctrl-alt-left'],
  },
  {
    id: 'right',
    category: 'windows',
    label: 'Tile Window to Right',
    defaultAccelerator: 'ctrl-super-right',
    alternateAccelerators: ['ctrl-alt-right'],
  },
  {
    id: 'top',
    category: 'windows',
    label: 'Tile Window to Top',
    defaultAccelerator: 'ctrl-super-up',
    alternateAccelerators: ['ctrl-alt-up'],
  },
  {
    id: 'bottom',
    category: 'windows',
    label: 'Tile Window to Bottom',
    defaultAccelerator: 'ctrl-super-down',
    alternateAccelerators: ['ctrl-alt-down'],
  },
  {
    id: 'fill',
    category: 'windows',
    label: 'Maximize / Fill Window',
    defaultAccelerator: 'ctrl-shift-super-f',
  },
  {
    id: 'center',
    category: 'windows',
    label: 'Center Window',
    defaultAccelerator: 'ctrl-super-c',
  },
  {
    id: 'back',
    category: 'windows',
    label: 'Return to Previous Size',
    defaultAccelerator: 'ctrl-super-r',
  },
  {
    id: 'full-screen',
    category: 'windows',
    label: 'Toggle Full Screen',
    defaultAccelerator: 'ctrl-super-f',
  },
  {
    id: 'minimize',
    category: 'windows',
    label: 'Minimize Window',
    defaultAccelerator: 'super-m',
  },
  {
    id: 'close',
    category: 'windows',
    label: 'Close Window',
    defaultAccelerator: 'super-w',
  },
  {
    id: 'tile',
    category: 'windows',
    label: 'Tile Windows of This Desktop',
    defaultAccelerator: 'alt-super-t',
  },
  {
    id: 'float',
    category: 'windows',
    label: 'Float Window',
    defaultAccelerator: 'alt-super-f',
  },
];

const MODIFIERS = ['ctrl', 'alt', 'shift', 'super'] as const;
type Modifier = (typeof MODIFIERS)[number];

const MODIFIER_ALIASES: Readonly<Record<string, Modifier>> = {
  ctrl: 'ctrl',
  control: 'ctrl',
  alt: 'alt',
  option: 'alt',
  opt: 'alt',
  shift: 'shift',
  super: 'super',
  meta: 'super',
  cmd: 'super',
  command: 'super',
  win: 'super',
};

const KEY_ALIASES: Readonly<Record<string, string>> = {
  ' ': 'space',
  spacebar: 'space',
  esc: 'escape',
  arrowleft: 'left',
  arrowright: 'right',
  arrowup: 'up',
  arrowdown: 'down',
  return: 'enter',
  '~': '`',
  '{': '[',
  '}': ']',
  '!': '1',
  '@': '2',
  '#': '3',
  $: '4',
  '%': '5',
  '^': '6',
  '&': '7',
  '*': '8',
  '(': '9',
  ')': '0',
};

const BARE_MODIFIER_KEYS = new Set([
  'control',
  'ctrl',
  'alt',
  'option',
  'shift',
  'meta',
  'super',
  'command',
  'os',
  'altgraph',
]);

/** Normalizes a single stroke such as `Shift+Cmd+4` or `super-shift-4` → `shift-super-4`. */
export function normalizeStroke(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase().replaceAll('+', '-');
  if (!cleaned) return null;
  const parts = cleaned.split('-').filter(Boolean);
  if (parts.length === 0) return null;
  const rawKey = parts.pop()!;
  const key = KEY_ALIASES[rawKey] ?? rawKey;
  if (!key || BARE_MODIFIER_KEYS.has(key)) return null;
  const mods = new Set<Modifier>();
  for (const part of parts) {
    const mapped = MODIFIER_ALIASES[part];
    if (!mapped) return null;
    mods.add(mapped);
  }
  const ordered = MODIFIERS.filter((m) => mods.has(m));
  return [...ordered, key].join('-');
}

/**
 * Normalizes either a single stroke (`shift-super-3`) or a multi-step chord sequence separated by
 * whitespace (`shift-super-4 space`).
 */
export function normalizeAccelerator(raw: string): string | null {
  const steps = raw.trim().split(/\s+/).filter(Boolean);
  if (steps.length === 0) return null;
  const normalized: string[] = [];
  for (const step of steps) {
    const stroke = normalizeStroke(step);
    if (!stroke) return null;
    normalized.push(stroke);
  }
  return normalized.join(' ');
}

const CODE_TO_KEY: Readonly<Record<string, string>> = {
  Space: 'space',
  Escape: 'escape',
  Tab: 'tab',
  Enter: 'enter',
  Backspace: 'backspace',
  Delete: 'delete',
  Backquote: '`',
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

function keyFromEventCode(code: string | undefined): string | undefined {
  if (!code) return undefined;
  if (CODE_TO_KEY[code]) return CODE_TO_KEY[code];
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code.toLowerCase();
  return undefined;
}

/** Extracts a normalized stroke from a DOM `KeyboardEvent` or `@kgx/host` `HostKeyEvent`. */
export function acceleratorFromKeyEvent(
  event: Pick<HostKeyEvent, 'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'> & {
    readonly code?: string;
  },
): string | null {
  const rawLower = event.key.toLowerCase();
  if (BARE_MODIFIER_KEYS.has(rawLower)) return null;
  const byCode = keyFromEventCode(event.code);
  const key = byCode ?? KEY_ALIASES[rawLower] ?? rawLower;
  if (!key || BARE_MODIFIER_KEYS.has(key)) return null;
  const parts = [
    event.ctrlKey ? 'ctrl' : null,
    event.altKey ? 'alt' : null,
    event.shiftKey ? 'shift' : null,
    event.metaKey ? 'super' : null,
    key,
  ].filter((part): part is string => part !== null);
  return normalizeStroke(parts.join('-'));
}

const MAC_SIGNS: Readonly<Record<Modifier, string>> = {
  ctrl: '⌃',
  alt: '⌥',
  shift: '⇧',
  super: '⌘',
};

const MAC_KEY_GLYPHS: Readonly<Record<string, string>> = {
  left: '←',
  right: '→',
  up: '↑',
  down: '↓',
  space: 'Space',
  tab: '⇥',
  escape: '⎋',
  enter: '↩',
  backspace: '⌫',
  delete: '⌦',
};

const CTRL_NAMES: Readonly<Record<Modifier, string>> = {
  ctrl: 'Ctrl',
  alt: 'Alt',
  shift: 'Shift',
  super: 'Super',
};

/** Formats a normalized accelerator or chord sequence into macOS glyphs (`⇧⌘4`) or Ctrl words. */
export function formatAccelerator(accelerator: string | null, style: KeyStyle = 'command'): string {
  if (!accelerator) return 'None';
  const steps = accelerator.split(' ').filter(Boolean);
  return steps
    .map((step) => {
      const parts = step.split('-');
      const key = parts.pop() ?? '';
      const mods = MODIFIERS.filter((m) => parts.includes(m));
      if (style === 'control') {
        const prettyKey =
          key.length === 1 ? key.toUpperCase() : key[0]!.toUpperCase() + key.slice(1);
        return [...mods.map((m) => CTRL_NAMES[m]), prettyKey].join('+');
      }
      const prettyKey = MAC_KEY_GLYPHS[key] ?? key.toUpperCase();
      return `${mods.map((m) => MAC_SIGNS[m]).join('')}${prettyKey}`;
    })
    .join('  then  ');
}
