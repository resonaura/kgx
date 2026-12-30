/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../core/ports.js';
import {
  attachGlobalShortcutManager,
  EMPTY_SHORTCUT_CONFIG,
  parseShortcutConfig,
  serializeShortcutConfig,
  ShortcutCenter,
} from './config.js';
import { DEFAULT_SHORTCUTS, normalizeAccelerator, normalizeStroke } from './defaults.js';
import { KeyLayers } from './layers.js';
import type {
  AppShortcutRule,
  InhibitOptions,
  InhibitToken,
  ResolvedShortcut,
  ShortcutCenterApi,
  ShortcutConfig,
  ShortcutConflict,
  ShortcutDefinition,
  ShortcutDispatchContext,
  ShortcutHandler,
  ShortcutRegistrationOptions,
  ShortcutSnapshot,
} from './types.js';

export {
  attachGlobalShortcutManager,
  parseShortcutConfig,
  serializeShortcutConfig,
  ShortcutCenter,
};

const CHORD_TIMEOUT_MS = 1200;

interface RegisteredEntry {
  readonly def: ShortcutDefinition;
  readonly handler: ShortcutHandler;
}

function scopesOverlap(a: ResolvedShortcut, b: ResolvedShortcut): boolean {
  if (a.scope === 'global' || b.scope === 'global') return true;
  if (a.appId === '*' || b.appId === '*') return true;
  return a.appId === b.appId;
}

/**
 * Centralized OS Global Hotkey Manager.
 * Intercepts key combinations and multi-step chord sequences before focused windows, normalizes
 * modifiers across Linux/macOS/Browser, detects conflicts across enabled shortcuts, supports
 * passthrough/inhibit tokens (keeping emergency Lock/Force-Quit/Stop-Recording intact), persists
 * overrides as JSON, and backs the developer `ShortcutCenter.register(...)` API.
 */
export class ShortcutManager {
  private readonly defaults: readonly ShortcutDefinition[];
  private readonly handlers = new Map<string, ShortcutHandler>();
  private readonly registrations = new Map<string, RegisteredEntry>();
  private readonly inhibitors = new Map<
    string,
    {
      readonly id: string;
      readonly reason: string;
      readonly appId?: string;
      readonly allowEmergency: boolean;
    }
  >();
  private readonly layers = new KeyLayers(() => this.invalidate());
  private readonly listeners = new Set<() => void>();
  private config: ShortcutConfig;
  private store: StorePort | null = null;
  private base: Readonly<Record<string, readonly string[]>> = {};
  private nextId = 1;
  private pendingChord: { readonly prefix: string; readonly expiresAt: number } | null = null;
  private chordTimer: ReturnType<typeof setTimeout> | undefined;
  private cachedSnapshot: ShortcutSnapshot | null = null;
  private appActionHandler:
    ((appId: string, menuAction: string, focusedApp?: string) => void) | null = null;

  constructor(
    options: {
      readonly defaults?: readonly ShortcutDefinition[];
      readonly store?: StorePort;
      readonly initialConfig?: ShortcutConfig;
    } = {},
  ) {
    this.defaults = options.defaults ?? DEFAULT_SHORTCUTS;
    this.store = options.store ?? null;
    this.config = options.initialConfig ?? parseShortcutConfig(this.store?.load());
  }

  attachStore(store: StorePort): void {
    this.store = store;
    this.reloadJson(store.load());
  }

  reloadJson(raw: string | null | undefined): void {
    if (!raw) return;
    this.config = parseShortcutConfig(raw);
    this.invalidate();
  }

  /** The keys that a command has before its override: of the keyboard, and of earlier settings. */
  setBase(keys: Readonly<Record<string, readonly string[]>>): void {
    if (JSON.stringify(keys) === JSON.stringify(this.base)) return;
    this.base = keys;
    this.invalidate();
  }

  toJson(): string {
    return serializeShortcutConfig(this.config);
  }

  bindHandler(actionId: string, handler: ShortcutHandler): () => void {
    this.handlers.set(actionId, handler);
    return () => {
      if (this.handlers.get(actionId) === handler) this.handlers.delete(actionId);
    };
  }

  setAppActionHandler(
    handler: ((appId: string, menuAction: string, focusedApp?: string) => void) | null,
  ): void {
    this.appActionHandler = handler;
  }

  registerAppShortcut(
    appId: string,
    actionId: string,
    defaultAccelerator: string,
    handler: ShortcutHandler,
    options: ShortcutRegistrationOptions = {},
  ): () => void {
    const normalized = normalizeAccelerator(defaultAccelerator);
    const id = `app:${appId}:${actionId}`;
    const def: ShortcutDefinition = {
      id,
      category: options.category ?? 'apps',
      label: options.label ?? actionId,
      defaultAccelerator: normalized ?? defaultAccelerator,
      trigger: (normalized ?? defaultAccelerator).includes(' ') ? 'chord' : 'keydown',
      emergency: options.emergency === true,
      appId,
      scope: options.scope ?? 'global',
    };
    this.registrations.set(id, { def, handler });
    this.invalidate();
    return () => {
      if (this.registrations.get(id)?.handler === handler) {
        this.registrations.delete(id);
        this.invalidate();
      }
    };
  }

  createCenter(): ShortcutCenterApi {
    return {
      register: (appId, actionId, defaultAccelerator, handler, options) =>
        this.registerAppShortcut(appId, actionId, defaultAccelerator, handler, options),
    };
  }

  inhibit(reason: string, options: InhibitOptions = {}): InhibitToken {
    const id = `inhibit-${this.nextId++}`;
    const allowEmergency = options.allowEmergency ?? true;
    this.inhibitors.set(id, {
      id,
      reason,
      ...(options.appId ? { appId: options.appId } : {}),
      allowEmergency,
    });
    this.clearPendingChord();
    this.invalidate();
    let released = false;
    return {
      id,
      reason,
      ...(options.appId ? { appId: options.appId } : {}),
      allowEmergency,
      release: () => {
        if (released) return;
        released = true;
        this.inhibitors.delete(id);
        this.invalidate();
      },
    };
  }

  /**
   * Takes keys before every shortcut, for something over the whole system, as a screen reader. What
   * `press` does not want goes on as always.
   */
  over(keys: readonly string[], press: (stroke: string) => boolean): () => void {
    return this.layers.over(keys, press);
  }

  setEnabled(id: string, enabled: boolean): void {
    if (this.config.appShortcuts.some((r) => r.id === id)) {
      this.commitConfig({
        ...this.config,
        appShortcuts: this.config.appShortcuts.map((r) => (r.id === id ? { ...r, enabled } : r)),
      });
      return;
    }
    const prev = this.config.overrides[id] ?? {};
    this.commitConfig({
      ...this.config,
      overrides: { ...this.config.overrides, [id]: { ...prev, enabled } },
    });
  }

  setAccelerator(id: string, rawAccelerator: string | null): void {
    const normalized = rawAccelerator === null ? null : normalizeAccelerator(rawAccelerator);
    if (rawAccelerator !== null && !normalized) return;
    if (this.config.appShortcuts.some((r) => r.id === id)) {
      if (normalized === null) {
        this.removeAppShortcut(id);
        return;
      }
      this.commitConfig({
        ...this.config,
        appShortcuts: this.config.appShortcuts.map((r) =>
          r.id === id ? { ...r, accelerator: normalized } : r,
        ),
      });
      return;
    }
    const prev = this.config.overrides[id] ?? {};
    this.commitConfig({
      ...this.config,
      overrides: { ...this.config.overrides, [id]: { ...prev, accelerator: normalized } },
    });
  }

  addAppShortcut(
    rule: Omit<AppShortcutRule, 'id' | 'enabled'> & { readonly enabled?: boolean },
  ): AppShortcutRule | null {
    const accelerator = normalizeAccelerator(rule.accelerator);
    const menuAction = rule.menuAction.trim();
    const appId = rule.appId.trim() || '*';
    if (!accelerator || !menuAction) return null;
    const created: AppShortcutRule = {
      id: `custom-${Date.now().toString(36)}-${this.nextId++}`,
      appId,
      menuAction,
      accelerator,
      enabled: rule.enabled ?? true,
    };
    this.commitConfig({ ...this.config, appShortcuts: [...this.config.appShortcuts, created] });
    return created;
  }

  removeAppShortcut(id: string): void {
    const next = this.config.appShortcuts.filter((rule) => rule.id !== id);
    if (next.length !== this.config.appShortcuts.length) {
      this.commitConfig({ ...this.config, appShortcuts: next });
    }
  }

  restoreDefaults(): void {
    this.commitConfig(EMPTY_SHORTCUT_CONFIG);
  }

  compositorKeys(): readonly string[] {
    const keys = new Set<string>(this.layers.keys);
    for (const item of this.state().items) {
      if (!item.enabled) continue;
      const all = [...(item.accelerator ? [item.accelerator] : []), ...item.alternateAccelerators];
      for (const acc of all) {
        const parts = acc.split(' ').filter(Boolean);
        if (parts[0]) keys.add(parts[0]);
        if (
          this.pendingChord &&
          parts.length === 2 &&
          parts[0] === this.pendingChord.prefix &&
          parts[1]
        ) {
          keys.add(parts[1]);
        }
      }
    }
    return [...keys];
  }

  toLegacyKeyOverrides(): Readonly<Record<string, readonly string[]>> {
    const overrides: Record<string, readonly string[]> = {};
    for (const item of this.state().items) {
      if (item.custom || item.appId) continue;
      overrides[item.id] =
        !item.enabled || !item.accelerator ? [] : [item.accelerator, ...item.alternateAccelerators];
    }
    return overrides;
  }

  dispatch(rawStroke: string, context: ShortcutDispatchContext = {}): boolean {
    const stroke = normalizeStroke(rawStroke);
    if (!stroke) return false;
    if (this.layers.press(stroke)) return true;
    const now = context.nowMs ?? Date.now();
    const { items } = this.state();

    if ([...this.inhibitors.values()].some((inh) => !inh.allowEmergency)) return false;
    const inhibited = this.inhibitors.size > 0;

    const allowed = (item: ResolvedShortcut): boolean => {
      if (!item.enabled) return false;
      if (inhibited && !item.emergency) return false;
      if (item.scope === 'app' && item.appId && item.appId !== '*') {
        return context.focusedApp === item.appId;
      }
      return true;
    };
    const matchesAcc = (item: ResolvedShortcut, target: string): boolean =>
      item.accelerator === target || item.alternateAccelerators.includes(target);

    if (this.pendingChord && now <= this.pendingChord.expiresAt) {
      const sequence = `${this.pendingChord.prefix} ${stroke}`;
      const chordMatch = items.find((item) => allowed(item) && matchesAcc(item, sequence));
      this.clearPendingChord();
      if (chordMatch) {
        this.invoke(chordMatch, sequence, context.focusedApp);
        return true;
      }
    } else if (this.pendingChord) {
      this.clearPendingChord();
    }

    const startsChord = items.some((item) => {
      if (!allowed(item)) return false;
      const all = [...(item.accelerator ? [item.accelerator] : []), ...item.alternateAccelerators];
      return all.some((acc) => acc.startsWith(`${stroke} `));
    });
    if (startsChord) this.armPendingChord(stroke, now);

    const candidates = items.filter((item) => allowed(item) && matchesAcc(item, stroke));
    if (candidates.length === 0) return false;
    const picked =
      candidates.find(
        (c) => c.custom && c.appId && c.appId !== '*' && c.appId === context.focusedApp,
      ) ??
      candidates.find((c) => c.custom && c.appId === '*') ??
      candidates.find((c) => c.scope === 'app') ??
      // The key that a command is set to comes before one that another only knows as well.
      candidates.find((c) => c.accelerator === stroke) ??
      candidates[0]!;
    this.invoke(picked, stroke, context.focusedApp);
    return true;
  }

  readonly state = (): ShortcutSnapshot => {
    if (this.cachedSnapshot) return this.cachedSnapshot;
    const items: ResolvedShortcut[] = [
      ...this.defaults.map((def) => this.resolveDefinition(def)),
      ...[...this.registrations.values()].map(({ def }) => this.resolveDefinition(def)),
      ...this.config.appShortcuts.map((rule): ResolvedShortcut => ({
        id: rule.id,
        category: 'apps',
        label: rule.menuAction,
        enabled: rule.enabled,
        accelerator: rule.accelerator,
        defaultAccelerator: rule.accelerator,
        alternateAccelerators: [],
        trigger: rule.accelerator.includes(' ') ? 'chord' : 'keydown',
        emergency: false,
        appId: rule.appId,
        scope: 'app',
        custom: true,
        menuAction: rule.menuAction,
      })),
    ];

    const byAccelerator = new Map<string, ResolvedShortcut[]>();
    for (const item of items) {
      if (!item.enabled || !item.accelerator) continue;
      const bucket = byAccelerator.get(item.accelerator);
      if (bucket) bucket.push(item);
      else byAccelerator.set(item.accelerator, [item]);
    }
    const conflicts = new Map<string, ShortcutConflict>();
    for (const [accelerator, group] of byAccelerator) {
      if (group.length < 2) continue;
      for (const item of group) {
        const colliding = group.filter(
          (other) => other.id !== item.id && scopesOverlap(item, other),
        );
        if (colliding.length > 0) {
          conflicts.set(item.id, {
            accelerator,
            ids: colliding.map((c) => c.id),
            labels: colliding.map((c) => c.label),
          });
        }
      }
    }

    this.cachedSnapshot = {
      items,
      conflicts,
      appShortcuts: this.config.appShortcuts,
      inhibited: this.inhibitors.size > 0,
      activeInhibitors: [...this.inhibitors.values()].map(({ id, reason }) => ({ id, reason })),
      pendingChord: this.pendingChord?.prefix ?? null,
    };
    return this.cachedSnapshot;
  };

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  dispose(): void {
    this.clearPendingChord();
    this.inhibitors.clear();
    this.listeners.clear();
  }

  private resolveDefinition(def: ShortcutDefinition): ResolvedShortcut {
    const override = this.config.overrides[def.id];
    const enabled = override?.enabled ?? true;
    const hasCustomAcc = override !== undefined && 'accelerator' in override;
    const base = this.base[def.id]?.flatMap((keys) => normalizeAccelerator(keys) ?? []);
    const [first = null, ...others] = base ?? [
      def.defaultAccelerator,
      ...(def.alternateAccelerators ?? []),
    ];
    const accelerator = hasCustomAcc ? (override.accelerator ?? null) : first;
    return {
      id: def.id,
      category: def.category,
      label: def.label,
      enabled,
      accelerator,
      defaultAccelerator: def.defaultAccelerator,
      alternateAccelerators: hasCustomAcc ? [] : others,
      trigger: def.trigger ?? (accelerator?.includes(' ') ? 'chord' : 'keydown'),
      emergency: def.emergency === true,
      ...(def.appId ? { appId: def.appId } : {}),
      scope: def.scope ?? 'global',
    };
  }

  private invoke(item: ResolvedShortcut, accelerator: string, focusedApp?: string): void {
    if (item.custom && item.menuAction) {
      this.appActionHandler?.(item.appId ?? '*', item.menuAction, focusedApp);
      return;
    }
    const registered = this.registrations.get(item.id);
    if (registered) {
      registered.handler({
        actionId: item.id,
        accelerator,
        ...(focusedApp ? { focusedApp } : {}),
        ...(item.appId ? { appId: item.appId } : {}),
      });
      return;
    }
    this.handlers.get(item.id)?.({
      actionId: item.id,
      accelerator,
      ...(focusedApp ? { focusedApp } : {}),
    });
  }

  private armPendingChord(prefix: string, now: number): void {
    clearTimeout(this.chordTimer);
    this.pendingChord = { prefix, expiresAt: now + CHORD_TIMEOUT_MS };
    this.chordTimer = setTimeout(() => this.clearPendingChord(), CHORD_TIMEOUT_MS);
    this.invalidate();
  }

  private clearPendingChord(): void {
    clearTimeout(this.chordTimer);
    this.chordTimer = undefined;
    if (this.pendingChord !== null) {
      this.pendingChord = null;
      this.invalidate();
    }
  }

  private commitConfig(next: ShortcutConfig): void {
    this.config = next;
    try {
      this.store?.save(serializeShortcutConfig(next));
    } catch {
      // Keep in-memory state consistent if storage fails.
    }
    this.invalidate();
  }

  private invalidate(): void {
    this.cachedSnapshot = null;
    for (const listener of this.listeners) listener();
  }
}
