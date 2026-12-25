/* SPDX-License-Identifier: Apache-2.0. */
import type { Support } from './services.js';

/** A tray menu entry: an item with an id the app handles, a separator, or a submenu. */
export type MenuEntry =
  | {
      readonly type?: 'item';
      readonly id: string;
      readonly label: string;
      readonly enabled?: boolean;
    }
  | { readonly type: 'separator' }
  | {
      readonly type: 'submenu';
      readonly label: string;
      readonly enabled?: boolean;
      readonly items: readonly MenuEntry[];
    };

/** Standard items the OS implements (copy, quit…); an Electron application menu needs them. */
export const MENU_ROLES = [
  'about',
  'services',
  'hide',
  'hideOthers',
  'unhide',
  'quit',
  'undo',
  'redo',
  'cut',
  'copy',
  'paste',
  'selectAll',
  'minimize',
  'zoom',
  'close',
  'togglefullscreen',
  'front',
  'appMenu',
  'editMenu',
  'windowMenu',
] as const;
export type MenuRole = (typeof MENU_ROLES)[number];

/** An application menu entry: also standard roles, and keyboard shortcuts on items. */
export type AppMenuEntry =
  | {
      readonly type?: 'item';
      readonly id: string;
      readonly label: string;
      readonly enabled?: boolean;
      /** Electron's accelerator syntax: `CmdOrCtrl+Shift+N`. */
      readonly accelerator?: string;
      /** An item that is on or off. Left out for one that is neither. */
      readonly checked?: boolean;
    }
  | { readonly type: 'separator' }
  | {
      readonly type: 'submenu';
      readonly label: string;
      readonly enabled?: boolean;
      readonly items: readonly AppMenuEntry[];
    }
  | { readonly type: 'role'; readonly role: MenuRole; readonly label?: string };

export interface ApplicationMenuService {
  readonly support: Support;
  /**
   * Replaces the menu bar (macOS) or the window's menu. The top level holds submenus and the
   * `appMenu`, `editMenu` and `windowMenu` roles only.
   */
  set(menus: readonly AppMenuEntry[]): Promise<void>;
  /** The id of each item the reader chooses; returns unsubscribe. */
  onSelect(listener: (id: string) => void): () => void;
}

export interface TrayOptions {
  /** A PNG, 16 to 32 pixels square (and @2x where the OS scales). */
  readonly icon: Uint8Array;
  /** macOS: a black-and-clear icon the menu bar recolors for light and dark. */
  readonly template?: boolean;
  readonly tooltip?: string;
  /** Text beside the icon in the macOS menu bar. */
  readonly title?: string;
  readonly items?: readonly MenuEntry[];
}

export interface TrayService {
  readonly support: Support;
  /** Shows the icon, or updates it in place. */
  set(options: TrayOptions): Promise<void>;
  remove(): Promise<void>;
  onSelect(listener: (id: string) => void): () => void;
  /** A click on the icon itself (where the OS reports one). */
  onClick(listener: () => void): () => void;
}

export type PowerEvent = 'suspend' | 'resume' | 'lock' | 'unlock' | 'ac' | 'battery' | 'shutdown';

export interface PowerService {
  readonly support: Support;
  onBattery(): Promise<boolean>;
  /** Seconds since the last keyboard or pointer input anywhere on the system. */
  idleSeconds(): Promise<number>;
  onChange(listener: (event: PowerEvent) => void): () => void;
}

export const MENU_LIMITS = { items: 64, depth: 4, text: 120, accelerator: 64 } as const;
const ACCELERATOR = /^[A-Za-z0-9+\-=,./;'[\]\\`]+$/;

function invalidMenu(): never {
  throw new TypeError('Invalid menu.');
}

function text(value: unknown, max: number = MENU_LIMITS.text): string {
  if (typeof value !== 'string' || !value || value.length > max) invalidMenu();
  return value;
}

function flag(value: unknown): boolean | undefined {
  if (value !== undefined && typeof value !== 'boolean') invalidMenu();
  return value;
}

function fields(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidMenu();
  const record: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value)) {
    if (!allowed.includes(key)) invalidMenu();
    record[key] = field;
  }
  return record;
}

function list(value: unknown, depth: number): unknown[] {
  if (!Array.isArray(value) || value.length > MENU_LIMITS.items || depth > MENU_LIMITS.depth)
    invalidMenu();
  return value;
}

/** Validates context and tray menus from untrusted callers; throws `Invalid menu.` otherwise. */
export function parseMenu(value: unknown, depth = 1): MenuEntry[] {
  return list(value, depth).map((raw): MenuEntry => {
    const kind: unknown = raw && typeof raw === 'object' ? Reflect.get(raw, 'type') : undefined;
    if (kind === 'separator') {
      fields(raw, ['type']);
      return { type: 'separator' };
    }
    if (kind === 'submenu') {
      const entry = fields(raw, ['type', 'label', 'enabled', 'items']);
      return {
        type: 'submenu',
        label: text(entry.label),
        enabled: flag(entry.enabled),
        items: parseMenu(entry.items, depth + 1),
      };
    }
    if (kind !== undefined && kind !== 'item') invalidMenu();
    const entry = fields(raw, ['type', 'id', 'label', 'enabled']);
    return {
      type: 'item',
      id: text(entry.id),
      label: text(entry.label),
      enabled: flag(entry.enabled),
    };
  });
}

const MENU_BAR_ROLES: readonly MenuRole[] = ['appMenu', 'editMenu', 'windowMenu'];

/** Validates an application menu: roles and accelerators besides what `parseMenu` takes. */
export function parseAppMenu(value: unknown, depth = 1): AppMenuEntry[] {
  const entries = parseAppMenuLevel(value, depth);
  if (depth === 1)
    for (const entry of entries)
      if (
        entry.type !== 'submenu' &&
        !(entry.type === 'role' && MENU_BAR_ROLES.includes(entry.role))
      )
        invalidMenu();
  return entries;
}

function parseAppMenuLevel(value: unknown, depth: number): AppMenuEntry[] {
  return list(value, depth).map((raw): AppMenuEntry => {
    const kind: unknown = raw && typeof raw === 'object' ? Reflect.get(raw, 'type') : undefined;
    if (kind === 'role') {
      const entry = fields(raw, ['type', 'role', 'label']);
      const role = MENU_ROLES.find((each) => each === entry.role);
      if (!role) invalidMenu();
      return {
        type: 'role',
        role,
        label: entry.label === undefined ? undefined : text(entry.label),
      };
    }
    if (kind === 'submenu') {
      const entry = fields(raw, ['type', 'label', 'enabled', 'items']);
      return {
        type: 'submenu',
        label: text(entry.label),
        enabled: flag(entry.enabled),
        items: parseAppMenu(entry.items, depth + 1),
      };
    }
    if (kind === 'separator') return parseMenu([raw], depth)[0] ?? invalidMenu();
    if (kind !== undefined && kind !== 'item') invalidMenu();
    const entry = fields(raw, ['type', 'id', 'label', 'enabled', 'accelerator', 'checked']);
    const accelerator =
      entry.accelerator === undefined
        ? undefined
        : text(entry.accelerator, MENU_LIMITS.accelerator);
    if (accelerator !== undefined && !ACCELERATOR.test(accelerator)) invalidMenu();
    return {
      type: 'item',
      id: text(entry.id),
      label: text(entry.label),
      enabled: flag(entry.enabled),
      accelerator,
      ...(entry.checked === undefined ? {} : { checked: flag(entry.checked) }),
    };
  });
}

const MAX_ICON_BYTES = 1024 * 1024;

function invalidTray(): TypeError {
  return new TypeError('Invalid tray.');
}

/** Validates tray options from untrusted callers; throws `Invalid tray.` otherwise. */
export function parseTrayOptions(value: unknown): TrayOptions {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalidTray();
  const keys = ['icon', 'template', 'tooltip', 'title', 'items'];
  if (Object.keys(value).some((key) => !keys.includes(key))) throw invalidTray();
  const icon: unknown = Reflect.get(value, 'icon');
  const template: unknown = Reflect.get(value, 'template');
  const items: unknown = Reflect.get(value, 'items');
  if (!(icon instanceof Uint8Array) || icon.length === 0 || icon.length > MAX_ICON_BYTES)
    throw invalidTray();
  if (template !== undefined && typeof template !== 'boolean') throw invalidTray();
  const label = (each: unknown): string | undefined => {
    if (each === undefined) return undefined;
    if (typeof each !== 'string' || each.length > MENU_LIMITS.text) throw invalidTray();
    return each;
  };
  return {
    icon,
    template,
    tooltip: label(Reflect.get(value, 'tooltip')),
    title: label(Reflect.get(value, 'title')),
    items: items === undefined ? undefined : parseMenu(items),
  };
}
