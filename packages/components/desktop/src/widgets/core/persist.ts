/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import {
  normalizeWidgetConfig,
  type WidgetInstanceSnapshot,
  type WidgetManifest,
  type WidgetProvider,
} from '../sdk/types.js';
import type { GridPlacement } from './grid.js';
import type { NotificationWidgetInstance, WidgetInstance } from './types.js';

let instanceSeq = 0;

/** Generates a collision-resistant instance identifier scoped to the widget kind. */
export function makeInstanceId(widgetId: string): string {
  const prefix = widgetId.replaceAll(/[^a-z0-9]/gi, '').slice(0, 12);
  instanceSeq += 1;
  return `w-${prefix}-${Date.now().toString(36)}-${instanceSeq.toString(36)}`;
}

/** Validates and restores persisted widget instances from `StorePort`. */
export function readPersistedInstances(
  store: StorePort | undefined,
): readonly WidgetInstance[] | null {
  if (!store) return null;
  const raw = store.load();
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const out: WidgetInstance[] = [];
    for (const item of parsed) {
      if (typeof item !== 'object' || item === null) continue;
      const r = item as Readonly<Record<string, unknown>>;
      if (typeof r.instanceId !== 'string' || typeof r.widgetId !== 'string') continue;
      const config = normalizeWidgetConfig(r.config);
      if (
        r.surface === 'desktop' &&
        (r.family === 'small' ||
          r.family === 'medium' ||
          r.family === 'large' ||
          r.family === 'extraLarge') &&
        typeof r.screenId === 'string' &&
        typeof r.col === 'number' &&
        typeof r.row === 'number'
      ) {
        out.push({
          instanceId: r.instanceId,
          widgetId: r.widgetId,
          surface: 'desktop',
          family: r.family,
          screenId: r.screenId,
          col: Math.max(0, Math.round(r.col)),
          row: Math.max(0, Math.round(r.row)),
          config,
        });
      } else if (
        r.surface === 'notificationCenter' &&
        (r.family === 'small' || r.family === 'medium' || r.family === 'large') &&
        typeof r.order === 'number'
      ) {
        out.push({
          instanceId: r.instanceId,
          widgetId: r.widgetId,
          surface: 'notificationCenter',
          family: r.family,
          order: r.order,
          config,
        });
      }
    }
    return out;
  } catch {
    return null;
  }
}

/** Applies neighbor collision relocations returned by `resolveMagneticDrop`. */
export function applyDesktopRelocations(
  instances: readonly WidgetInstance[],
  relocated: readonly GridPlacement[],
  replaceId: string,
  replacement: WidgetInstance,
): readonly WidgetInstance[] {
  const relocMap = new Map(relocated.map((r) => [r.instanceId, r]));
  return instances.map((item) => {
    if (item.instanceId === replaceId) return replacement;
    const moved = relocMap.get(item.instanceId);
    if (moved && item.surface === 'desktop') {
      return { ...item, col: moved.col, row: moved.row };
    }
    return item;
  });
}

/** Converts internal instances into read-only public SDK configuration snapshots. */
export function snapshotWidgetInstances(
  instances: readonly WidgetInstance[],
): readonly WidgetInstanceSnapshot[] {
  return instances.map((inst) =>
    inst.surface === 'desktop'
      ? {
          instanceId: inst.instanceId,
          widgetId: inst.widgetId,
          surface: 'desktop',
          family: inst.family,
          screenId: inst.screenId,
          col: inst.col,
          row: inst.row,
          config: inst.config,
        }
      : {
          instanceId: inst.instanceId,
          widgetId: inst.widgetId,
          surface: 'notificationCenter',
          family: inst.family,
          order: inst.order,
          config: inst.config,
        },
  );
}

export function sortWidgetManifests(
  providers: Iterable<WidgetProvider>,
): readonly WidgetManifest[] {
  return [...providers]
    .map((p) => p.manifest)
    .sort(
      (a, b) => a.appName.localeCompare(b.appName) || a.displayName.localeCompare(b.displayName),
    );
}

export function moveInstanceToNotificationCenter(
  instances: readonly WidgetInstance[],
  inst: WidgetInstance,
  provider: WidgetProvider | undefined,
  insertIndex?: number,
): readonly WidgetInstance[] {
  const family: 'small' | 'medium' | 'large' =
    inst.family === 'extraLarge'
      ? (provider?.manifest.supportedFamilies.find(
          (f): f is 'small' | 'medium' | 'large' => f !== 'extraLarge',
        ) ?? 'large')
      : inst.family;

  const existingNc = instances
    .filter(
      (i): i is NotificationWidgetInstance =>
        i.surface === 'notificationCenter' && i.instanceId !== inst.instanceId,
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
  const at = insertIndex === undefined ? 0 : Math.max(0, Math.min(existingNc.length, insertIndex));
  const orderedNc = [...existingNc.slice(0, at), moved, ...existingNc.slice(at)].map(
    (item, idx) => ({ ...item, order: idx }),
  );
  const desktopOnly = instances.filter(
    (i) => i.surface === 'desktop' && i.instanceId !== inst.instanceId,
  );
  return [...desktopOnly, ...orderedNc];
}

export function reorderNotificationInstances(
  instances: readonly WidgetInstance[],
  instanceId: string,
  targetIndex: number,
): readonly WidgetInstance[] | null {
  const nc = instances
    .filter((i): i is NotificationWidgetInstance => i.surface === 'notificationCenter')
    .sort((a, b) => a.order - b.order);
  const from = nc.findIndex((i) => i.instanceId === instanceId);
  if (from < 0) return null;
  const [picked] = nc.splice(from, 1);
  if (!picked) return null;
  nc.splice(Math.max(0, Math.min(nc.length, targetIndex)), 0, picked);
  const desktopOnly = instances.filter((i) => i.surface === 'desktop');
  return [...desktopOnly, ...nc.map((item, idx) => ({ ...item, order: idx }))];
}
