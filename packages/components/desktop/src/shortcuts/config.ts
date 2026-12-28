/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { normalizeAccelerator } from './defaults.js';
import type {
  AppShortcutRule,
  ShortcutCenterApi,
  ShortcutConfig,
  ShortcutHandler,
  ShortcutOverride,
  ShortcutRegistrationOptions,
} from './types.js';

export const EMPTY_SHORTCUT_CONFIG: ShortcutConfig = {
  version: 1,
  overrides: {},
  appShortcuts: [],
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseShortcutConfig(raw: string | null | undefined): ShortcutConfig {
  if (!raw) return EMPTY_SHORTCUT_CONFIG;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isObject(parsed)) return EMPTY_SHORTCUT_CONFIG;
    const overrides: Record<string, ShortcutOverride> = {};
    if (isObject(parsed.overrides)) {
      for (const [id, entry] of Object.entries(parsed.overrides)) {
        if (!isObject(entry)) continue;
        const enabled = typeof entry.enabled === 'boolean' ? entry.enabled : undefined;
        let accelerator: string | null | undefined;
        if (entry.accelerator === null) {
          accelerator = null;
        } else if (typeof entry.accelerator === 'string') {
          accelerator = normalizeAccelerator(entry.accelerator) ?? undefined;
        }
        overrides[id] = {
          ...(enabled !== undefined ? { enabled } : {}),
          ...(accelerator !== undefined ? { accelerator } : {}),
        };
      }
    }
    const appShortcuts: AppShortcutRule[] = [];
    if (Array.isArray(parsed.appShortcuts)) {
      for (const rule of parsed.appShortcuts) {
        if (!isObject(rule)) continue;
        const id = typeof rule.id === 'string' && rule.id.trim() ? rule.id : undefined;
        const appId = typeof rule.appId === 'string' && rule.appId.trim() ? rule.appId : undefined;
        const menuAction =
          typeof rule.menuAction === 'string' && rule.menuAction.trim()
            ? rule.menuAction.trim()
            : undefined;
        const accelerator =
          typeof rule.accelerator === 'string' ? normalizeAccelerator(rule.accelerator) : null;
        const enabled = typeof rule.enabled === 'boolean' ? rule.enabled : true;
        if (id && appId && menuAction && accelerator) {
          appShortcuts.push({ id, appId, menuAction, accelerator, enabled });
        }
      }
    }
    return { version: 1, overrides, appShortcuts };
  } catch {
    return EMPTY_SHORTCUT_CONFIG;
  }
}

export function serializeShortcutConfig(config: ShortcutConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}

export interface ShortcutRegistrar {
  registerAppShortcut(
    appId: string,
    actionId: string,
    defaultAccelerator: string,
    handler: ShortcutHandler,
    options?: ShortcutRegistrationOptions,
  ): () => void;
}

let activeManager: ShortcutRegistrar | null = null;
const queuedRegistrations = new Set<{
  readonly appId: string;
  readonly actionId: string;
  readonly defaultAccelerator: string;
  readonly handler: ShortcutHandler;
  readonly options?: ShortcutRegistrationOptions;
  unregister?: () => void;
}>();

export function attachGlobalShortcutManager(manager: ShortcutRegistrar): () => void {
  activeManager = manager;
  for (const pending of queuedRegistrations) {
    pending.unregister?.();
    pending.unregister = manager.registerAppShortcut(
      pending.appId,
      pending.actionId,
      pending.defaultAccelerator,
      pending.handler,
      pending.options,
    );
  }
  return () => {
    if (activeManager !== manager) return;
    for (const pending of queuedRegistrations) {
      pending.unregister?.();
      pending.unregister = undefined;
    }
    activeManager = null;
  };
}

/**
 * Developer / App Shortcut API (`ShortcutCenter.register(appId, actionId, defaultAccelerator, handler)`).
 * Bundled and third-party `.app` bundles register global or app-scoped shortcuts here; they
 * automatically appear in Settings -> Keyboard -> Keyboard Shortcuts and honor user remapping.
 */
export const ShortcutCenter: ShortcutCenterApi = {
  register(appId, actionId, defaultAccelerator, handler, options) {
    const record: {
      readonly appId: string;
      readonly actionId: string;
      readonly defaultAccelerator: string;
      readonly handler: ShortcutHandler;
      readonly options?: ShortcutRegistrationOptions;
      unregister?: () => void;
    } = {
      appId,
      actionId,
      defaultAccelerator,
      handler,
      ...(options ? { options } : {}),
    };
    queuedRegistrations.add(record);
    if (activeManager) {
      record.unregister = activeManager.registerAppShortcut(
        appId,
        actionId,
        defaultAccelerator,
        handler,
        options,
      );
    }
    return () => {
      record.unregister?.();
      queuedRegistrations.delete(record);
    };
  },
};
