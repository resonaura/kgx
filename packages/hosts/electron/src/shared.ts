/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

// Process-neutral: imported by main, preload and renderer. No Electron runtime imports.

import type { FailureReport, RecoveryInfo } from './recovery.js';
import type { ElectronWindowAction, ElectronWindowChrome } from './types.js';

export interface NativeContextMenuOption {
  id: string;
  label: string;
  type?: 'normal' | 'separator' | 'submenu';
  enabled?: boolean;
  items?: NativeContextMenuOption[];
}

export interface PickTextFileOptions {
  readonly prompt: string;
  readonly maxBytes: number;
  readonly maxBytesError: string;
}

export interface PickedTextFile {
  readonly name: string;
  readonly text: string;
  readonly byteLength: number;
}

export const WINDOW_ACTIONS = ['close', 'minimize', 'maximize', 'fullscreen'] as const;
export const RECOVERY_ACTIONS = ['reload', 'restart', 'copy', 'close'] as const;
export type RecoveryAction = (typeof RECOVERY_ACTIONS)[number];

/** IPC channel names. `hostChannels('haus:el')` reproduces the Haus desktop names exactly. */
export interface HostChannels {
  readonly windowChrome: string;
  readonly windowChromeChanged: string;
  readonly windowAction: string;
  readonly openExternal: string;
  readonly showContextMenu: string;
  readonly pickTextFile: string;
  readonly reportFailure: string;
  readonly getRecovery: string;
  readonly recoveryAction: string;
}

export function hostChannels(prefix = 'kgx'): HostChannels {
  return {
    windowChrome: `${prefix}:window-chrome`,
    windowChromeChanged: `${prefix}:window-chrome-changed`,
    windowAction: `${prefix}:window-action`,
    openExternal: `${prefix}:open-external`,
    showContextMenu: `${prefix}:context-menu`,
    pickTextFile: `${prefix}:pick-text-file`,
    reportFailure: `${prefix}:failure`,
    getRecovery: `${prefix}:recovery`,
    recoveryAction: `${prefix}:recovery-action`,
  };
}

/** What the preload exposes to the page (see `createHostBridge`). */
export interface ElectronHostBridge {
  readonly platform: NodeJS.Platform;
  getWindowChrome(): Promise<ElectronWindowChrome>;
  onWindowChrome(listener: (chrome: ElectronWindowChrome) => void): () => void;
  windowAction(action: ElectronWindowAction): Promise<void>;
  openExternal(url: string): Promise<void>;
  showContextMenu(items: readonly NativeContextMenuOption[]): Promise<string | null>;
  pickTextFile(options: PickTextFileOptions): Promise<PickedTextFile | null>;
  reportFailure(report: FailureReport): Promise<void>;
  getRecovery(): Promise<RecoveryInfo>;
  recoveryAction(action: RecoveryAction): Promise<void>;
}

// --- Validation of renderer payloads (the main process treats them as untrusted). ---

function oneOf<T extends string>(values: readonly T[], value: unknown, what: string): T {
  const match = values.find((candidate) => candidate === value);
  if (match === undefined) throw new Error(`Invalid ${what}.`);
  return match;
}

export const parseWindowAction = (value: unknown): ElectronWindowAction =>
  oneOf(WINDOW_ACTIONS, value, 'window action');

export const parseRecoveryAction = (value: unknown): RecoveryAction =>
  oneOf(RECOVERY_ACTIONS, value, 'recovery action');

export const MENU_LIMITS = { items: 64, depth: 4, label: 256 } as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Keeps at most 64 items per level and 4 levels; labels are strings capped at 256 characters. */
export function parseMenuItems(value: unknown, depth = 1): NativeContextMenuOption[] {
  if (!Array.isArray(value)) throw new Error('Invalid context menu.');
  return value.slice(0, MENU_LIMITS.items).map((raw): NativeContextMenuOption => {
    if (!isRecord(raw)) throw new Error('Invalid context menu item.');
    const type =
      raw.type === undefined
        ? 'normal'
        : oneOf(['normal', 'separator', 'submenu'], raw.type, 'menu item type');
    const item: NativeContextMenuOption = {
      id: String(raw.id ?? ''),
      label: String(raw.label ?? '').slice(0, MENU_LIMITS.label),
      type,
      enabled: raw.enabled !== false,
    };
    if (type === 'submenu' && depth < MENU_LIMITS.depth && raw.items !== undefined) {
      item.items = parseMenuItems(raw.items, depth + 1);
    }
    return item;
  });
}

export function parsePickTextFileOptions(value: unknown): Partial<PickTextFileOptions> {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) throw new Error('Invalid file picker options.');
  const options: { prompt?: string; maxBytes?: number; maxBytesError?: string } = {};
  if (typeof value.prompt === 'string') options.prompt = value.prompt.slice(0, 256);
  if (typeof value.maxBytesError === 'string')
    options.maxBytesError = value.maxBytesError.slice(0, 512);
  if (value.maxBytes !== undefined) {
    if (
      typeof value.maxBytes !== 'number' ||
      !Number.isSafeInteger(value.maxBytes) ||
      value.maxBytes < 0
    ) {
      throw new Error('Invalid file size limit.');
    }
    options.maxBytes = value.maxBytes;
  }
  return options;
}
