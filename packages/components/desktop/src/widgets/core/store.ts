/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Screen } from '@kgx/spaces';
import type { StorePort } from '../../core/ports.js';
import {
  defaultWidgetConfig,
  normalizeWidgetConfig,
  WIDGET_FAMILY_METRICS,
  type ActionIntentResult,
  type WidgetConfig,
  type WidgetConfigValue,
  type WidgetFamily,
  type WidgetInstanceSnapshot,
  type WidgetProvider,
  type WidgetSelectOption,
} from '../sdk/types.js';
import {
  WIDGET_IPC_TOPICS,
  type WidgetReloadIpcPayload,
  type WidgetSnapshotPushIpcPayload,
} from '../sdk/ipc.js';
import {
  findNearestFreeSlot,
  gridSpecForScreen,
  resolveMagneticDrop,
  type GridPlacement,
} from './grid.js';
import {
  applyDesktopRelocations,
  makeInstanceId,
  readPersistedInstances,
  snapshotWidgetInstances,
} from './persist.js';
import { WidgetTimelineRunner } from './timeline.js';
import {
  DEFAULT_WIDGET_SCREEN,
  type DesktopWidgetInstance,
  type NotificationWidgetInstance,
  type WidgetInstance,
  type WidgetManagerOptions,
  type WidgetsPort,
  type WidgetsState,
} from './types.js';

export type {
  DesktopWidgetInstance,
  NotificationWidgetInstance,
  WidgetInstance,
  WidgetManagerOptions,
  WidgetRuntimeEntry,
  WidgetsPort,
  WidgetsState,
} from './types.js';

/**
 * Core YuzuOS Widget runtime: registry, persisted desktop & Notification Center layout,
 * scheduled + push timelines, low-power/occlusion throttling, and isolated Action Intent runner.
 */
export class WidgetManager implements WidgetsPort {
  private readonly providers = new Map<string, WidgetProvider>();
  private readonly providerUnsubs = new Map<string, () => void>();
  private readonly listeners = new Set<() => void>();
  private readonly throttleReasons = new Set<string>();
  private readonly store: StorePort | undefined;
  private readonly now: () => number;
  private readonly ipcUnsubs: (() => void)[] = [];
  private readonly runner: WidgetTimelineRunner;
  private current: WidgetsState;

  constructor(options: WidgetManagerOptions = {}) {
    this.store = options.store;
    this.now = options.now ?? Date.now;
    const restored = readPersistedInstances(this.store);
    this.current = {
      manifests: [],
      instances: restored ?? options.initial ?? [],
      runtime: {},
      throttled: false,
      version: 0,
    };
    this.runner = new WidgetTimelineRunner(
      this.now,
      (id) => this.current.instances.find((i) => i.instanceId === id),
      (id) => this.providers.get(id),
      () => this.current.throttled,
      (id, entry) => this.emit({ runtime: { ...this.current.runtime, [id]: entry } }),
      (widgetId) => this.reloadTimelines(widgetId),
    );

    if (options.ipc) {
      this.ipcUnsubs.push(
        options.ipc.on(WIDGET_IPC_TOPICS.reloadTimelines, (msg) => {
          const data = msg.data as WidgetReloadIpcPayload | null;
          if (typeof data?.widgetId === 'string' && data.widgetId.length > 0) {
            this.reloadTimelines(data.widgetId);
          } else {
            for (const provider of this.providers.values()) {
              if (provider.manifest.appId === msg.from) this.reloadTimelines(provider.manifest.id);
            }
          }
        }),
        options.ipc.on(WIDGET_IPC_TOPICS.pushSnapshot, (msg) => {
          const data = msg.data as Partial<WidgetSnapshotPushIpcPayload> | null;
          if (!data || typeof data.widgetId !== 'string') return;
          const now = this.now();
          const nextRuntime = { ...this.current.runtime };
          let changed = false;
          for (const inst of this.current.instances) {
            if (inst.widgetId !== data.widgetId) continue;
            if (data.instanceId !== undefined && inst.instanceId !== data.instanceId) continue;
            nextRuntime[inst.instanceId] = { data: data.data, updatedAt: now, loading: false };
            changed = true;
          }
          if (changed) this.emit({ runtime: nextRuntime });
        }),
      );
    }
  }

  readonly state = (): WidgetsState => this.current;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(patch: Partial<WidgetsState>, persist = false): void {
    this.current = { ...this.current, ...patch, version: this.current.version + 1 };
    if (persist && this.store) this.store.save(JSON.stringify(this.current.instances));
    for (const listener of this.listeners) listener();
  }

  providerOf(widgetId: string): WidgetProvider | undefined {
    return this.providers.get(widgetId);
  }

  register(provider: WidgetProvider): () => void {
    const id = provider.manifest.id;
    this.providerUnsubs.get(id)?.();
    this.providers.set(id, provider);
    if (provider.subscribe) {
      this.providerUnsubs.set(
        id,
        provider.subscribe(() => this.reloadTimelines(id)),
      );
    }

    const manifests = [...this.providers.values()]
      .map((p) => p.manifest)
      .sort(
        (a, b) => a.appName.localeCompare(b.appName) || a.displayName.localeCompare(b.displayName),
      );

    const nextRuntime = { ...this.current.runtime };
    const nextInstances = this.current.instances.map((inst) => {
      if (inst.widgetId !== id) return inst;
      const config = normalizeWidgetConfig(inst.config, provider.manifest.configurationSchema);
      nextRuntime[inst.instanceId] = {
        data: provider.placeholder(inst.family, config),
        updatedAt: this.now(),
        loading: true,
      };
      return { ...inst, config };
    });

    this.emit({ manifests, instances: nextInstances, runtime: nextRuntime });
    for (const inst of nextInstances) {
      if (inst.widgetId === id) void this.runner.refresh(inst.instanceId);
    }

    return () => {
      this.providerUnsubs.get(id)?.();
      this.providerUnsubs.delete(id);
      this.providers.delete(id);
      const rest = [...this.providers.values()].map((p) => p.manifest);
      this.emit({ manifests: rest });
    };
  }

  getCurrentConfigurations(): readonly WidgetInstanceSnapshot[] {
    return snapshotWidgetInstances(this.current.instances);
  }

  private desktopPlacements(screenId: string): readonly GridPlacement[] {
    return this.current.instances
      .filter((i): i is DesktopWidgetInstance => i.surface === 'desktop' && i.screenId === screenId)
      .map(({ instanceId, family, col, row }) => ({ instanceId, family, col, row }));
  }

  addWidget(params: {
    readonly widgetId: string;
    readonly family: WidgetFamily;
    readonly surface: 'desktop' | 'notificationCenter';
    readonly screen?: Screen;
    readonly preferredCol?: number;
    readonly preferredRow?: number;
    readonly config?: WidgetConfig;
  }): WidgetInstance | null {
    const provider = this.providers.get(params.widgetId);
    if (!provider) return null;
    const supported = provider.manifest.supportedFamilies;
    let family: WidgetFamily = supported.includes(params.family)
      ? params.family
      : (supported[0] ?? 'small');
    if (
      params.surface === 'notificationCenter' &&
      !WIDGET_FAMILY_METRICS[family].allowsNotificationCenter
    ) {
      family = supported.find((f) => WIDGET_FAMILY_METRICS[f].allowsNotificationCenter) ?? 'large';
    }
    const config = normalizeWidgetConfig(
      params.config ?? defaultWidgetConfig(provider.manifest.configurationSchema),
      provider.manifest.configurationSchema,
    );
    const instanceId = makeInstanceId(params.widgetId);

    let created: WidgetInstance;
    if (params.surface === 'desktop') {
      const screen = params.screen ?? DEFAULT_WIDGET_SCREEN;
      const spec = gridSpecForScreen(screen);
      const slot = findNearestFreeSlot(
        spec,
        this.desktopPlacements(screen.id),
        family,
        params.preferredCol ?? 0,
        params.preferredRow ?? 0,
      );
      if (!slot) return null;
      created = {
        instanceId,
        widgetId: params.widgetId,
        surface: 'desktop',
        family,
        screenId: screen.id,
        col: slot.col,
        row: slot.row,
        config,
      };
    } else {
      const ncItems = this.current.instances.filter((i) => i.surface === 'notificationCenter');
      const minOrder = ncItems.reduce((m, i) => Math.min(m, i.order), 0);
      created = {
        instanceId,
        widgetId: params.widgetId,
        surface: 'notificationCenter',
        family: family === 'extraLarge' ? 'large' : family,
        order: minOrder - 1,
        config,
      };
    }

    const runtime = {
      ...this.current.runtime,
      [instanceId]: {
        data: provider.placeholder(created.family, config),
        updatedAt: this.now(),
        loading: true,
      },
    };
    this.emit({ instances: [...this.current.instances, created], runtime }, true);
    void this.runner.refresh(instanceId);
    return created;
  }

  moveDesktopWidget(params: {
    readonly instanceId: string;
    readonly screen: Screen;
    readonly x: number;
    readonly y: number;
  }): void {
    const inst = this.current.instances.find((i) => i.instanceId === params.instanceId);
    if (!inst || inst.surface !== 'desktop') return;
    const spec = gridSpecForScreen(params.screen);
    const snap = resolveMagneticDrop({
      spec,
      placed: this.desktopPlacements(params.screen.id),
      family: inst.family,
      x: params.x,
      y: params.y,
      excludeId: inst.instanceId,
    });
    const instances = applyDesktopRelocations(
      this.current.instances,
      snap.relocated,
      inst.instanceId,
      { ...inst, screenId: params.screen.id, col: snap.col, row: snap.row },
    );
    this.emit({ instances }, true);
  }

  moveToDesktop(params: {
    readonly instanceId: string;
    readonly screen: Screen;
    readonly x: number;
    readonly y: number;
  }): void {
    const inst = this.current.instances.find((i) => i.instanceId === params.instanceId);
    if (!inst) return;
    const spec = gridSpecForScreen(params.screen);
    const snap = resolveMagneticDrop({
      spec,
      placed: this.desktopPlacements(params.screen.id),
      family: inst.family,
      x: params.x,
      y: params.y,
      excludeId: inst.instanceId,
    });
    const instances = applyDesktopRelocations(
      this.current.instances,
      snap.relocated,
      inst.instanceId,
      {
        instanceId: inst.instanceId,
        widgetId: inst.widgetId,
        surface: 'desktop',
        family: inst.family,
        screenId: params.screen.id,
        col: snap.col,
        row: snap.row,
        config: inst.config,
      },
    );
    this.emit({ instances }, true);
  }

  moveToNotificationCenter(instanceId: string, insertIndex?: number): void {
    const inst = this.current.instances.find((i) => i.instanceId === instanceId);
    if (!inst) return;
    const provider = this.providers.get(inst.widgetId);
    const family: 'small' | 'medium' | 'large' =
      inst.family === 'extraLarge'
        ? (provider?.manifest.supportedFamilies.find(
            (f): f is 'small' | 'medium' | 'large' => f !== 'extraLarge',
          ) ?? 'large')
        : inst.family;

    const existingNc = this.current.instances
      .filter(
        (i): i is NotificationWidgetInstance =>
          i.surface === 'notificationCenter' && i.instanceId !== instanceId,
      )
      .sort((a, b) => a.order - b.order);

    const moved: NotificationWidgetInstance = {
      instanceId: inst.instanceId,
      widgetId: inst.widgetId,
      surface: 'notificationCenter',
      family,
      order: 0,
      config: inst.config,
    };
    const at =
      insertIndex === undefined ? 0 : Math.max(0, Math.min(existingNc.length, insertIndex));
    const orderedNc = [...existingNc.slice(0, at), moved, ...existingNc.slice(at)].map(
      (item, idx) => ({ ...item, order: idx }),
    );
    const desktopOnly = this.current.instances.filter(
      (i) => i.surface === 'desktop' && i.instanceId !== instanceId,
    );
    this.emit({ instances: [...desktopOnly, ...orderedNc] }, true);
    void this.runner.refresh(instanceId);
  }

  reorderNotificationCenter(instanceId: string, targetIndex: number): void {
    const nc = this.current.instances
      .filter((i): i is NotificationWidgetInstance => i.surface === 'notificationCenter')
      .sort((a, b) => a.order - b.order);
    const from = nc.findIndex((i) => i.instanceId === instanceId);
    if (from < 0) return;
    const [picked] = nc.splice(from, 1);
    if (!picked) return;
    nc.splice(Math.max(0, Math.min(nc.length, targetIndex)), 0, picked);
    const desktopOnly = this.current.instances.filter((i) => i.surface === 'desktop');
    this.emit(
      { instances: [...desktopOnly, ...nc.map((item, idx) => ({ ...item, order: idx }))] },
      true,
    );
  }

  resizeWidget(instanceId: string, family: WidgetFamily, screen?: Screen): void {
    const inst = this.current.instances.find((i) => i.instanceId === instanceId);
    if (!inst || inst.family === family) return;
    const provider = this.providers.get(inst.widgetId);
    if (provider && !provider.manifest.supportedFamilies.includes(family)) return;

    if (inst.surface === 'notificationCenter') {
      if (family === 'extraLarge') return;
      const instances = this.current.instances.map((item) =>
        item.instanceId === instanceId && item.surface === 'notificationCenter'
          ? { ...item, family }
          : item,
      );
      this.emit({ instances }, true);
      void this.runner.refresh(instanceId);
      return;
    }

    const activeScreen = screen ?? { ...DEFAULT_WIDGET_SCREEN, id: inst.screenId };
    const spec = gridSpecForScreen(activeScreen);
    const snap = resolveMagneticDrop({
      spec,
      placed: this.desktopPlacements(inst.screenId),
      family,
      x: spec.originX + inst.col * spec.step,
      y: spec.originY + inst.row * spec.step,
      excludeId: inst.instanceId,
    });
    const instances = applyDesktopRelocations(
      this.current.instances,
      snap.relocated,
      inst.instanceId,
      { ...inst, family, col: snap.col, row: snap.row },
    );
    this.emit({ instances }, true);
    void this.runner.refresh(instanceId);
  }

  updateConfig(instanceId: string, patch: Partial<WidgetConfig>): void {
    const inst = this.current.instances.find((i) => i.instanceId === instanceId);
    if (!inst) return;
    const provider = this.providers.get(inst.widgetId);
    const config = normalizeWidgetConfig(
      { ...inst.config, ...patch },
      provider?.manifest.configurationSchema,
    );
    const instances = this.current.instances.map((item) =>
      item.instanceId === instanceId ? { ...item, config } : item,
    );
    this.emit({ instances }, true);
    void this.runner.refresh(instanceId);
  }

  removeWidget(instanceId: string): void {
    this.runner.forget(instanceId);
    const nextRuntime = { ...this.current.runtime };
    delete nextRuntime[instanceId];
    this.emit(
      {
        instances: this.current.instances.filter((i) => i.instanceId !== instanceId),
        runtime: nextRuntime,
      },
      true,
    );
  }

  reloadTimelines(widgetId?: string): void {
    for (const inst of this.current.instances) {
      if (widgetId === undefined || inst.widgetId === widgetId) {
        void this.runner.refresh(inst.instanceId, true);
      }
    }
  }

  reloadAllTimelines(): void {
    this.reloadTimelines();
  }

  setThrottled(reason: string, active: boolean): void {
    const before = this.throttleReasons.size > 0;
    if (active) this.throttleReasons.add(reason);
    else this.throttleReasons.delete(reason);
    const after = this.throttleReasons.size > 0;
    if (before === after) return;
    this.emit({ throttled: after });
    if (after) this.runner.clearAllTimers();
    else this.reloadAllTimelines();
  }

  runIntent(
    instanceId: string,
    intentId: string,
    payload?: Readonly<Record<string, WidgetConfigValue>>,
  ): Promise<ActionIntentResult> {
    return this.runner.runIntent(instanceId, intentId, payload);
  }

  async loadConfigOptions(
    widgetId: string,
    queryKey: string,
  ): Promise<readonly WidgetSelectOption[]> {
    const provider = this.providers.get(widgetId);
    if (!provider?.loadOptions) return [];
    try {
      return await Promise.resolve(provider.loadOptions(queryKey));
    } catch {
      return [];
    }
  }

  dispose(): void {
    for (const stop of this.ipcUnsubs.splice(0)) stop();
    for (const stop of this.providerUnsubs.values()) stop();
    this.providerUnsubs.clear();
    this.runner.clearAllTimers();
    this.listeners.clear();
  }
}
