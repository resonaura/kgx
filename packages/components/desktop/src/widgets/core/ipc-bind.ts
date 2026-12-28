/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  WIDGET_IPC_TOPICS,
  type WidgetIpcTransport,
  type WidgetReloadIpcPayload,
  type WidgetSnapshotPushIpcPayload,
} from '../sdk/ipc.js';
import type { WidgetProvider } from '../sdk/types.js';
import type { WidgetInstance, WidgetRuntimeEntry } from './types.js';

export function ownsWidgetApp(senderAppId: string, providerAppId: string): boolean {
  if (!senderAppId) return false;
  if (senderAppId === providerAppId) return true;
  const tail = senderAppId.split('.').at(-1);
  return tail !== undefined && tail.length > 0 && tail === providerAppId;
}

export function bindWidgetManagerIpc(params: {
  readonly ipc: WidgetIpcTransport;
  readonly now: () => number;
  readonly getProvider: (widgetId: string) => WidgetProvider | undefined;
  readonly allProviders: () => Iterable<WidgetProvider>;
  readonly getInstances: () => readonly WidgetInstance[];
  readonly getRuntime: () => Readonly<Record<string, WidgetRuntimeEntry>>;
  readonly reloadTimelines: (widgetId?: string) => void;
  readonly setRuntime: (runtime: Readonly<Record<string, WidgetRuntimeEntry>>) => void;
}): readonly (() => void)[] {
  const {
    ipc,
    now,
    getProvider,
    allProviders,
    getInstances,
    getRuntime,
    reloadTimelines,
    setRuntime,
  } = params;

  return [
    ipc.on(WIDGET_IPC_TOPICS.reloadTimelines, (msg) => {
      const data = msg.data as WidgetReloadIpcPayload | null;
      if (typeof data?.widgetId === 'string' && data.widgetId.length > 0) {
        const provider = getProvider(data.widgetId);
        if (!provider || ownsWidgetApp(msg.from, provider.manifest.appId)) {
          reloadTimelines(data.widgetId);
        }
      } else {
        for (const provider of allProviders()) {
          if (ownsWidgetApp(msg.from, provider.manifest.appId)) {
            reloadTimelines(provider.manifest.id);
          }
        }
      }
    }),
    ipc.on(WIDGET_IPC_TOPICS.pushSnapshot, (msg) => {
      const data = msg.data as Partial<WidgetSnapshotPushIpcPayload> | null;
      if (!data || typeof data.widgetId !== 'string') return;
      const provider = getProvider(data.widgetId);
      if (provider && !ownsWidgetApp(msg.from, provider.manifest.appId)) return;
      const ts = now();
      const nextRuntime = { ...getRuntime() };
      let changed = false;
      for (const inst of getInstances()) {
        if (inst.widgetId !== data.widgetId) continue;
        if (data.instanceId !== undefined && inst.instanceId !== data.instanceId) continue;
        nextRuntime[inst.instanceId] = { data: data.data, updatedAt: ts, loading: false };
        changed = true;
      }
      if (changed) setRuntime(nextRuntime);
    }),
  ];
}
