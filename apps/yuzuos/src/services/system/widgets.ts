/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import * as React from 'react';
import { WidgetManager, type WidgetsPort } from '@kgx/desktop';
import {
  createCalendarWidgetProvider,
  createClockWidgetProvider,
  createMonitorWidgetProvider,
  createNotesWidgetProvider,
  createStocksWidgetProvider,
  createWeatherWidgetProvider,
  parseWidgetManifestList,
  WIDGET_IPC_TOPICS,
  WidgetLink,
  type ActionIntentResult,
  type StocksSource,
  type WidgetIpcTransport,
  type WidgetManifest,
  type WidgetProvider,
  type WidgetRegisterIpcPayload,
  type WidgetSelectOption,
  type WidgetUnregisterIpcPayload,
} from '@kgx/desktop/widgets';
import { stateFile } from '../../apps/folders.js';
import { placeBy } from '../locator/place.js';
import { openWeather, openMonitor, type MonitorSession } from '@kgx/desktop/programs';
import { insets, pct } from '@kgx/ir';
import { Box, Stack, Text } from '@kgx/ui';
import type { Plain } from '@kgx/yuzu-host';
import type { Hub } from '@kgx/yuzu-host/node';
import { linuxMonitor } from '@kgx/yuzu-monitor/client';
import {
  dataFolders,
  discoverWidgetBundles,
  watchWidgetFolders,
  type DiscoveredWidgetManifest,
  type Env,
  type Registry,
} from '@kgx/yuzu-registry/node';
import { widgetsFile } from '../../apps/folders.js';
import { appIdOf, programOf } from '../../programs/names.js';
import { stocksSource } from '../stocks.js';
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

function sendIpcIntent(
  ipc: WidgetIpcTransport,
  appId: string,
  appName: string,
  request: Parameters<NonNullable<WidgetProvider['performIntent']>>[0],
): Promise<ActionIntentResult> {
  return new Promise<ActionIntentResult>((resolve) => {
    const requestId = `req-${++ipcSeq}`;
    const timer = setTimeout(() => {
      stop();
      resolve({ ok: false, message: `${appName} did not respond.`, reloadTimeline: false });
    }, IPC_REQUEST_TIMEOUT_MS);
    const stop = ipc.on(WIDGET_IPC_TOPICS.intentResult, (msg) => {
      const payload = msg.data as { requestId?: string; result?: ActionIntentResult } | null;
      if (payload?.requestId !== requestId || !payload.result) return;
      clearTimeout(timer);
      stop();
      resolve(payload.result);
    });
    void ipc.send(appId, WIDGET_IPC_TOPICS.runIntent, { requestId, request }).then((delivered) => {
      if (!delivered) {
        clearTimeout(timer);
        stop();
        resolve({ ok: false, message: `${appName} is not running.`, reloadTimeline: false });
      }
    });
  });
}

function sendIpcOptionsQuery(
  ipc: WidgetIpcTransport,
  appId: string,
  widgetId: string,
  queryKey: string,
): Promise<readonly WidgetSelectOption[]> {
  return new Promise<readonly WidgetSelectOption[]>((resolve) => {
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
      .send(appId, WIDGET_IPC_TOPICS.queryOptions, { requestId, widgetId, queryKey })
      .then((delivered) => {
        if (!delivered) {
          clearTimeout(timer);
          stop();
          resolve([]);
        }
      });
  });
}

/**
 * Adapts a discovered or dynamically IPC-registered widget manifest into a fault-isolated IPC
 * provider. Snapshot updates arrive over `pushSnapshot`, while Action Intents and dynamic option
 * queries run in the background over `Hub` IPC.
 */
function createIpcWidgetProvider(
  manifest: WidgetManifest,
  ipc: WidgetIpcTransport,
): WidgetProvider<ExternalSnapshot> {
  const placeholder: ExternalSnapshot = {
    title: manifest.displayName,
    subtitle: manifest.appName,
    ...(manifest.description ? { lines: [manifest.description] } : {}),
  };

  return {
    manifest,
    placeholder: () => placeholder,
    getTimeline: ({ now }) => ({
      entries: [{ date: now, data: placeholder }],
      policy: manifest.refreshPolicy.intervalSeconds > 0 ? 'atEnd' : 'never',
    }),
    performIntent: (request) => sendIpcIntent(ipc, manifest.appId, manifest.appName, request),
    loadOptions: (queryKey) => sendIpcOptionsQuery(ipc, manifest.appId, manifest.id, queryKey),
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
            { key: i, size: 12, tone: 'secondary', style: { typography: { maxLines: 2 } } },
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

function manifestOfDiscovered(discovered: DiscoveredWidgetManifest): WidgetManifest {
  return {
    id: discovered.id,
    appId: discovered.appId,
    appName: discovered.appName,
    displayName: discovered.displayName,
    description: discovered.description,
    supportedFamilies: discovered.supportedFamilies,
    ...(discovered.entryPath ? { entry: discovered.entryPath } : {}),
    ...(discovered.prefersFullColor ? { prefersFullColor: true } : {}),
    ...(discovered.edgeToEdge ? { edgeToEdge: true } : {}),
    refreshPolicy: discovered.refreshPolicy,
    ...(discovered.intents ? { intents: discovered.intents } : {}),
    ...(discovered.configurationSchema
      ? { configurationSchema: discovered.configurationSchema }
      : {}),
  };
}

/** Its thread starts when the widget is first in sight, and it reads only while it is. */
let load: MonitorSession | undefined;
const loadSession = (): MonitorSession =>
  (load ??= openMonitor(
    {
      backend: linuxMonitor({ report: (error) => console.error(`System Load: ${String(error)}`) }),
      copy: () => undefined,
      show: () => undefined,
    },
    { load: () => null, save: () => undefined },
  ));

/** The lists that Stocks writes. Prices are asked for only while a widget shows them. */
let market: StocksSource | undefined;
const stocks = (): StocksSource =>
  (market ??= stocksSource(process.env, (error) => console.error(`Stocks: ${String(error)}`)));

// Read the same cities and forecast cache as Weather without racing its writer. Only ask
// for a position when a visible timeline needs the automatic location.
function weatherWidget() {
  const store = openStore(join(dirname(stateFile(process.env)), 'weather.json'), (message) =>
    console.error('Weather', message),
  );
  const read = () =>
    openWeather(store, undefined, {
      seedDemoLocations: false,
      readOnly: true,
      locate: () => placeBy([]),
    });
  const base = createWeatherWidgetProvider(read());
  return {
    ...base,
    subscribe: undefined,
    loadOptions: async (key: string) =>
      createWeatherWidgetProvider(read()).loadOptions?.(key) ?? [],
    getTimeline: async (params: Parameters<typeof base.getTimeline>[0]) => {
      const session = read();
      try {
        const id = params.config.locationId;
        if (id && id !== 'auto') await session.refresh(id);
        else if (!(await session.locate(false))) await session.refresh();
        return await createWeatherWidgetProvider(session).getTimeline(params);
      } finally {
        session.dispose();
      }
    },
  };
}

const SYSTEM_WIDGET_FACTORIES: Readonly<Record<string, () => WidgetProvider>> = {
  'com.kazumigx.yuzuos.clock.world': () => createClockWidgetProvider(),
  'com.kazumigx.yuzuos.notes.checklist': () =>
    createNotesWidgetProvider(undefined, { demo: false }),
  'com.kazumigx.yuzuos.weather.forecast': weatherWidget,
  'com.kazumigx.yuzuos.calendar.upcoming': () =>
    createCalendarWidgetProvider(undefined, { demo: false }),
  'com.kazumigx.yuzuos.monitor.usage': () => createMonitorWidgetProvider(loadSession()),
  'com.kazumigx.yuzuos.stocks.watchlist': () => createStocksWidgetProvider(stocks()),
};

function createBundleProvider(manifest: WidgetManifest, ipc: WidgetIpcTransport): WidgetProvider {
  const builtinFactory = SYSTEM_WIDGET_FACTORIES[manifest.id];
  if (!builtinFactory) return createIpcWidgetProvider(manifest, ipc);
  const base = builtinFactory();
  return {
    ...base,
    manifest: { ...base.manifest, appId: manifest.appId, appName: manifest.appName },
    performIntent: (request) =>
      sendIpcIntent(ipc, manifest.appId, manifest.appName, request).then((res) =>
        res.ok || !base.performIntent ? res : base.performIntent(request),
      ),
    loadOptions: async (queryKey) => {
      const live = await sendIpcOptionsQuery(ipc, manifest.appId, manifest.id, queryKey);
      if (live.length > 0) return live;
      return base.loadOptions ? base.loadOptions(queryKey) : [];
    },
  };
}

/**
 * Starts the YuzuOS Linux widget runtime: persisted placements, `.app/Contents/Widgets/` and
 * `~/.local/share/yuzu/widgets/` hot-watched discovery, per-app Hub IPC registration, and
 * automatic registry + instance cleanup when an `.app` bundle is removed.
 */
export function openWidgets(options: {
  readonly env: Env;
  readonly bundles: string;
  readonly hub: Hub;
  readonly registry?: Pick<Registry, 'state' | 'subscribe'>;
  readonly report: (message: string) => void;
}): { readonly port: WidgetsPort; readonly stop: () => void } {
  const { env, bundles, hub, registry, report } = options;
  const hubIpc = hub.services('yuzuos.shell').ipc;
  const ipc: WidgetIpcTransport = {
    send: (to, topic, data) => hubIpc.send(to, topic, data as Plain),
    on: (topic, listener) => hubIpc.on(topic, listener),
  };

  const manager = new WidgetManager({
    store: openStore(widgetsFile(env), report),
    initial: [],
    ipc,
  });

  const installedIds = (): ReadonlySet<string> | null =>
    registry ? new Set(registry.state().programs.map((p) => p.id)) : null;

  // Register system defaults only for apps present (or when running without a bundle registry);
  // discovered `.app/Contents/Widgets/widgets.json` manifests take ownership as soon as scanned.
  const fallbackWidgets = new Map<string, { readonly appId: string; readonly stop: () => void }>();
  const initialInstalled = installedIds();
  for (const [id, factory] of Object.entries(SYSTEM_WIDGET_FACTORIES)) {
    const base = factory();
    const fullAppId = appIdOf(base.manifest.appId);
    if (
      initialInstalled &&
      initialInstalled.size > 0 &&
      !initialInstalled.has(fullAppId) &&
      !initialInstalled.has(base.manifest.appId)
    ) {
      continue;
    }
    const provider = createBundleProvider({ ...base.manifest, appId: fullAppId }, ipc);
    fallbackWidgets.set(id, { appId: fullAppId, stop: manager.register(provider) });
  }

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

  const externalStops = new Map<string, { readonly appId: string; readonly stop: () => void }>();
  const dynamicWidgets = new Map<string, { readonly appId: string; readonly stop: () => void }>();
  let disposed = false;

  const syncExternal = async (): Promise<void> => {
    try {
      const { widgets, broken } = await discoverWidgetBundles({ appFolders, widgetFolders });
      if (disposed) return;
      for (const { path, reason } of broken) report(`widget manifest ${path}: ${reason}`);

      const discoveredIds = new Set(widgets.map((w) => w.id));
      for (const [id] of externalStops) {
        if (!discoveredIds.has(id)) {
          externalStops.delete(id);
          // Bundle or widgets.json was removed from disk: purge catalog entry and placed instances.
          manager.unregister(id, { purgeInstances: true });
        }
      }
      for (const discovered of widgets) {
        if (externalStops.has(discovered.id)) continue;
        const manifest = manifestOfDiscovered(discovered);
        const fallback = fallbackWidgets.get(manifest.id);
        if (fallback) {
          fallbackWidgets.delete(manifest.id);
        }
        const provider = createBundleProvider(manifest, ipc);
        externalStops.set(manifest.id, {
          appId: manifest.appId,
          stop: manager.register(provider),
        });
      }
    } catch (error) {
      report(`widget discovery: ${String(error)}`);
    }
  };

  // Allow apps to register/unregister their own widgets at runtime over Hub IPC (scoped to msg.from).
  const stopIpcRegister = ipc.on(WIDGET_IPC_TOPICS.registerWidget, (msg) => {
    const payload = msg.data as Partial<WidgetRegisterIpcPayload> | null;
    if (!payload?.manifest || !msg.from) return;
    const [parsed] = parseWidgetManifestList([{ ...payload.manifest, appId: msg.from }]);
    if (!parsed) return;
    const scoped: WidgetManifest = { ...parsed, appId: msg.from };
    const provider = createBundleProvider(scoped, ipc);
    dynamicWidgets.set(scoped.id, { appId: msg.from, stop: manager.register(provider) });
  });

  const stopIpcUnregister = ipc.on(WIDGET_IPC_TOPICS.unregisterWidget, (msg) => {
    const payload = msg.data as Partial<WidgetUnregisterIpcPayload> | null;
    if (!payload || typeof payload.widgetId !== 'string' || !msg.from) return;
    const existing = manager.providerOf(payload.widgetId);
    if (!existing || existing.manifest.appId !== msg.from) return;
    dynamicWidgets.delete(payload.widgetId);
    externalStops.delete(payload.widgetId);
    fallbackWidgets.delete(payload.widgetId);
    manager.unregister(payload.widgetId, { purgeInstances: payload.purgeInstances === true });
  });

  // Watch the installed program registry so removing any `.app` purges its widgets & instances.
  let prevProgramIds = new Set(registry ? registry.state().programs.map((p) => p.id) : []);
  const stopRegistry = registry?.subscribe(() => {
    const nextProgramIds = new Set(registry.state().programs.map((p) => p.id));
    for (const removedAppId of prevProgramIds) {
      if (nextProgramIds.has(removedAppId)) continue;
      const shortId = programOf(removedAppId);
      for (const map of [externalStops, dynamicWidgets, fallbackWidgets]) {
        for (const [wid, entry] of map) {
          if (entry.appId === removedAppId || (shortId && entry.appId === shortId)) {
            map.delete(wid);
          }
        }
      }
      manager.unregisterApp(removedAppId, { purgeInstances: true });
      if (shortId) manager.unregisterApp(shortId, { purgeInstances: true });
    }
    prevProgramIds = nextProgramIds;
    void syncExternal();
  });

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
      stopRegistry?.();
      stopIpcRegister();
      stopIpcUnregister();
      for (const { stop } of externalStops.values()) stop();
      externalStops.clear();
      for (const { stop } of dynamicWidgets.values()) stop();
      dynamicWidgets.clear();
      for (const { stop } of fallbackWidgets.values()) stop();
      fallbackWidgets.clear();
      manager.dispose();
    },
  };
}
