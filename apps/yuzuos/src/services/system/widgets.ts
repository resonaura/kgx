/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir } from 'node:os';
import { join } from 'node:path';
import * as React from 'react';
import {
  DEFAULT_WIDGET_INSTANCES,
  registerBuiltinWidgets,
  WidgetManager,
  type WidgetsPort,
} from '@kgx/desktop';
import {
  WIDGET_IPC_TOPICS,
  WidgetLink,
  type ActionIntentResult,
  type WidgetIpcTransport,
  type WidgetProvider,
  type WidgetSelectOption,
} from '@kgx/desktop/widgets';
import { insets, pct } from '@kgx/ir';
import { Box, Stack, Text } from '@kgx/ui';
import type { Plain } from '@kgx/yuzu-host';
import type { Hub } from '@kgx/yuzu-host/node';
import {
  dataFolders,
  discoverWidgetBundles,
  watchWidgetFolders,
  type DiscoveredWidgetManifest,
  type Env,
} from '@kgx/yuzu-registry/node';
import { widgetsFile } from '../../apps/folders.js';
import { openStore } from '../store.js';

interface ExternalSnapshot {
  readonly title?: string;
  readonly subtitle?: string;
  readonly value?: string;
  readonly lines?: readonly string[];
  readonly link?: string;
}

const IPC_REQUEST_TIMEOUT_MS = 5_000;
let ipcSeq = 0;

function asSnapshot(data: unknown, fallback: ExternalSnapshot): ExternalSnapshot {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return fallback;
  const r = data as Readonly<Record<string, unknown>>;
  return {
    title: typeof r.title === 'string' ? r.title : fallback.title,
    subtitle: typeof r.subtitle === 'string' ? r.subtitle : fallback.subtitle,
    value: typeof r.value === 'string' ? r.value : fallback.value,
    lines: Array.isArray(r.lines)
      ? r.lines.filter((line): line is string => typeof line === 'string').slice(0, 6)
      : fallback.lines,
    link: typeof r.link === 'string' ? r.link : fallback.link,
  };
}

/**
 * Adapts a discovered third-party `widgets.json` manifest into a fault-isolated IPC widget
 * provider. Snapshot updates arrive over `WIDGET_IPC_TOPICS.pushSnapshot` and Action Intents /
 * dynamic option queries execute in the background over `Hub` IPC.
 */
function createDiscoveredProvider(
  manifest: DiscoveredWidgetManifest,
  ipc: WidgetIpcTransport,
): WidgetProvider<ExternalSnapshot> {
  const placeholder: ExternalSnapshot = {
    title: manifest.displayName,
    subtitle: manifest.appName,
    ...(manifest.description ? { lines: [manifest.description] } : {}),
  };

  return {
    manifest: {
      id: manifest.id,
      appId: manifest.appId,
      appName: manifest.appName,
      displayName: manifest.displayName,
      description: manifest.description,
      supportedFamilies: manifest.supportedFamilies,
      ...(manifest.entryPath ? { entry: manifest.entryPath } : {}),
      ...(manifest.prefersFullColor ? { prefersFullColor: true } : {}),
      ...(manifest.edgeToEdge ? { edgeToEdge: true } : {}),
      refreshPolicy: manifest.refreshPolicy,
      ...(manifest.intents ? { intents: manifest.intents } : {}),
      ...(manifest.configurationSchema
        ? { configurationSchema: manifest.configurationSchema }
        : {}),
    },
    placeholder: () => placeholder,
    getTimeline: ({ now }) => ({
      entries: [{ date: now, data: placeholder }],
      policy: manifest.refreshPolicy.intervalSeconds > 0 ? 'atEnd' : 'never',
    }),
    performIntent: (request) =>
      new Promise<ActionIntentResult>((resolve) => {
        const requestId = `req-${++ipcSeq}`;
        const timer = setTimeout(() => {
          stop();
          resolve({
            ok: false,
            message: `${manifest.appName} did not respond.`,
            reloadTimeline: false,
          });
        }, IPC_REQUEST_TIMEOUT_MS);
        const stop = ipc.on(WIDGET_IPC_TOPICS.intentResult, (msg) => {
          const payload = msg.data as { requestId?: string; result?: ActionIntentResult } | null;
          if (payload?.requestId !== requestId || !payload.result) return;
          clearTimeout(timer);
          stop();
          resolve(payload.result);
        });
        void ipc
          .send(manifest.appId, WIDGET_IPC_TOPICS.runIntent, { requestId, request })
          .then((delivered) => {
            if (!delivered) {
              clearTimeout(timer);
              stop();
              resolve({
                ok: false,
                message: `${manifest.appName} is not running.`,
                reloadTimeline: false,
              });
            }
          });
      }),
    loadOptions: (queryKey) =>
      new Promise<readonly WidgetSelectOption[]>((resolve) => {
        const requestId = `opt-${++ipcSeq}`;
        const timer = setTimeout(() => {
          stop();
          resolve([]);
        }, IPC_REQUEST_TIMEOUT_MS);
        const stop = ipc.on(WIDGET_IPC_TOPICS.optionsResult, (msg) => {
          const payload = msg.data as { requestId?: string; options?: WidgetSelectOption[] } | null;
          if (payload?.requestId !== requestId) return;
          clearTimeout(timer);
          stop();
          resolve(Array.isArray(payload.options) ? payload.options : []);
        });
        void ipc
          .send(manifest.appId, WIDGET_IPC_TOPICS.queryOptions, {
            requestId,
            widgetId: manifest.id,
            queryKey,
          })
          .then((delivered) => {
            if (!delivered) {
              clearTimeout(timer);
              stop();
              resolve([]);
            }
          });
      }),
    render: (ctx) => {
      const snap = asSnapshot(ctx.data, placeholder);
      const mono = ctx.renderingMode === 'monochrome';
      const inner = React.createElement(
        Stack,
        { gapPx: 4, align: 'stretch', style: { layout: { width: pct(100), height: pct(100) } } },
        React.createElement(
          Text,
          { size: 11, weight: 700, tone: mono ? 'secondary' : 'accent' },
          snap.subtitle ?? manifest.appName,
        ),
        React.createElement(
          Text,
          { size: 15, weight: 600, tone: 'primary', style: { typography: { truncate: true } } },
          snap.title ?? manifest.displayName,
        ),
        snap.value
          ? React.createElement(Text, { size: 22, weight: 700, tone: 'primary' }, snap.value)
          : null,
        ...(snap.lines ?? []).map((line, i) =>
          React.createElement(
            Text,
            {
              key: i,
              size: 12,
              tone: 'secondary',
              style: { typography: { maxLines: 2 } },
            },
            line,
          ),
        ),
      );
      return React.createElement(WidgetLink, {
        context: ctx,
        ...(snap.link ? { uri: snap.link } : {}),
        label: `Open ${manifest.displayName}`,
        style: { layout: { width: pct(100), height: pct(100), padding: insets(0) } },
        children: React.createElement(
          Box,
          { style: { layout: { width: pct(100), height: pct(100) } } },
          inner,
        ),
      });
    },
  };
}

/**
 * Starts the YuzuOS Linux widget runtime: persisted placements, built-in providers, Hub IPC
 * bridge, and hot-watched discovery across `/Applications/*.app/Contents/Widgets/` and
 * `~/.local/share/yuzu/widgets/`.
 */
export function openWidgets(options: {
  readonly env: Env;
  readonly bundles: string;
  readonly hub: Hub;
  readonly report: (message: string) => void;
}): { readonly port: WidgetsPort; readonly stop: () => void } {
  const { env, bundles, hub, report } = options;
  const hubIpc = hub.services('yuzuos.shell').ipc;
  const ipc: WidgetIpcTransport = {
    send: (to, topic, data) => hubIpc.send(to, topic, data as Plain),
    on: (topic, listener) => hubIpc.on(topic, listener),
  };

  const manager = new WidgetManager({
    store: openStore(widgetsFile(env), report),
    initial: DEFAULT_WIDGET_INSTANCES,
    ipc,
  });
  const stopBuiltin = registerBuiltinWidgets(manager);

  const userHome = env.HOME ?? homedir();
  const dataDirs = dataFolders(env);
  const userData = dataDirs[0] ?? join(userHome, '.local/share');
  const appFolders = [...new Set([bundles, '/Applications', join(userData, 'yuzu/applications')])];
  const widgetFolders = [
    ...new Set([
      join(userData, 'yuzu/widgets'),
      ...dataDirs.map((dir) => join(dir, 'yuzu/widgets')),
      ...dataDirs.map((dir) => join(dir, 'yuzuos/widgets')),
    ]),
  ];

  const externalStops = new Map<string, () => void>();
  let disposed = false;

  const syncExternal = async (): Promise<void> => {
    try {
      const { widgets, broken } = await discoverWidgetBundles({ appFolders, widgetFolders });
      if (disposed) return;
      for (const { path, reason } of broken) report(`widget manifest ${path}: ${reason}`);

      const discoveredIds = new Set(widgets.map((w) => w.id));
      for (const [id, unreg] of externalStops) {
        if (!discoveredIds.has(id)) {
          unreg();
          externalStops.delete(id);
        }
      }
      for (const manifest of widgets) {
        if (externalStops.has(manifest.id) || manager.providerOf(manifest.id)) continue;
        externalStops.set(manifest.id, manager.register(createDiscoveredProvider(manifest, ipc)));
      }
    } catch (error) {
      report(`widget discovery: ${String(error)}`);
    }
  };

  void syncExternal();
  const stopWatch = watchWidgetFolders(
    [...appFolders, ...widgetFolders],
    () => void syncExternal(),
    report,
  );

  return {
    port: manager,
    stop: () => {
      disposed = true;
      stopWatch();
      for (const unreg of externalStops.values()) unreg();
      externalStops.clear();
      stopBuiltin();
      manager.dispose();
    },
  };
}
