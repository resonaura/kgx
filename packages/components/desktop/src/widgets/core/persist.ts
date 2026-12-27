/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { normalizeWidgetConfig, type WidgetInstanceSnapshot } from '../sdk/types.js';
import type { GridPlacement } from './grid.js';
import type { WidgetInstance } from './types.js';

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
