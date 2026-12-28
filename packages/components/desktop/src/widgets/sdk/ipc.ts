/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  ActionIntentRequest,
  ActionIntentResult,
  WidgetConfigField,
  WidgetManifest,
  WidgetSelectOption,
} from './types.js';

/**
 * Standard IPC topic names and JSON-safe payload contracts between the YuzuOS desktop shell
 * and external `.app` widget providers over `YuzuHost.ipc`.
 */

export const WIDGET_IPC_TOPICS = {
  /** App -> Shell: request immediate timeline reload for one or all widgets belonging to the app. */
  reloadTimelines: 'yuzu.widget.timeline.reload',
  /** App -> Shell: push a fresh serializable snapshot directly to active widget instances. */
  pushSnapshot: 'yuzu.widget.snapshot.push',
  /** App -> Shell: dynamically register or update a widget manifest owned by the sending app. */
  registerWidget: 'yuzu.widget.registry.register',
  /** App -> Shell: dynamically unregister a widget owned by the sending app. */
  unregisterWidget: 'yuzu.widget.registry.unregister',
  /** Shell -> App: execute an interactive Action Intent in the background without opening UI. */
  runIntent: 'yuzu.widget.intent.run',
  /** App -> Shell: completion response for a background Action Intent request. */
  intentResult: 'yuzu.widget.intent.result',
  /** Shell -> App: query dynamic options for a `dynamicOptions` configuration field. */
  queryOptions: 'yuzu.widget.options.query',
  /** App -> Shell: options response for a `dynamicOptions` query. */
  optionsResult: 'yuzu.widget.options.result',
} as const;

export interface WidgetReloadIpcPayload {
  /** Omit or pass `null` to reload every widget registered by the sending app. */
  readonly widgetId?: string | null;
}

export interface WidgetSnapshotPushIpcPayload {
  readonly widgetId: string;
  readonly instanceId?: string;
  readonly data: unknown;
}

export interface WidgetRegisterIpcPayload {
  readonly manifest: WidgetManifest;
}

export interface WidgetUnregisterIpcPayload {
  readonly widgetId: string;
  readonly purgeInstances?: boolean;
}

export interface WidgetIntentIpcPayload {
  readonly requestId: string;
  readonly request: ActionIntentRequest;
}

export interface WidgetIntentResultIpcPayload {
  readonly requestId: string;
  readonly result: ActionIntentResult;
}

export interface WidgetOptionsQueryIpcPayload {
  readonly requestId: string;
  readonly widgetId: string;
  readonly queryKey: string;
}

export interface WidgetOptionsResultIpcPayload {
  readonly requestId: string;
  readonly options: readonly WidgetSelectOption[];
}

/** Minimal structural IPC subset matching `@kgx/yuzu-host` `IpcService` without adding a layer cycle. */
export interface WidgetIpcTransport {
  send(to: string, topic: string, data: unknown): Promise<boolean>;
  on(
    topic: string,
    listener: (message: {
      readonly from: string;
      readonly topic: string;
      readonly data: unknown;
    }) => void,
  ): () => void;
}

/**
 * Helper for external YuzuOS `.app` programs to notify the desktop shell when app data changes
 * (`WidgetCenter.reloadTimelines`) and handle background widget intents without opening a window.
 */
export function createAppWidgetBridge(params: {
  readonly ipc: WidgetIpcTransport;
  readonly shellAppId?: string;
  readonly onIntent?: (
    request: ActionIntentRequest,
  ) => Promise<ActionIntentResult> | ActionIntentResult;
  readonly onQueryOptions?: (
    widgetId: string,
    queryKey: string,
  ) => Promise<readonly WidgetSelectOption[]> | readonly WidgetSelectOption[];
}): {
  readonly reloadTimelines: (widgetId?: string) => Promise<boolean>;
  readonly pushSnapshot: (widgetId: string, data: unknown, instanceId?: string) => Promise<boolean>;
  readonly registerWidget: (manifest: WidgetManifest) => Promise<boolean>;
  readonly unregisterWidget: (
    widgetId: string,
    options?: { readonly purgeInstances?: boolean },
  ) => Promise<boolean>;
  readonly dispose: () => void;
} {
  const shellId = params.shellAppId ?? 'yuzuos.shell';
  const stops: (() => void)[] = [];

  if (params.onIntent) {
    const handle = params.onIntent;
    stops.push(
      params.ipc.on(WIDGET_IPC_TOPICS.runIntent, (msg) => {
        const payload = msg.data as Partial<WidgetIntentIpcPayload> | null;
        if (!payload?.requestId || !payload.request) return;
        void Promise.resolve(handle(payload.request))
          .then(
            (result) =>
              params.ipc.send(msg.from, WIDGET_IPC_TOPICS.intentResult, {
                requestId: payload.requestId,
                result,
              }),
            (error: unknown) =>
              params.ipc.send(msg.from, WIDGET_IPC_TOPICS.intentResult, {
                requestId: payload.requestId,
                result: {
                  ok: false,
                  message: error instanceof Error ? error.message : String(error),
                  reloadTimeline: false,
                },
              }),
          )
          .catch(() => undefined);
      }),
    );
  }

  if (params.onQueryOptions) {
    const query = params.onQueryOptions;
    stops.push(
      params.ipc.on(WIDGET_IPC_TOPICS.queryOptions, (msg) => {
        const payload = msg.data as Partial<WidgetOptionsQueryIpcPayload> | null;
        if (!payload?.requestId || !payload.widgetId || !payload.queryKey) return;
        void Promise.resolve(query(payload.widgetId, payload.queryKey))
          .then((options) =>
            params.ipc.send(msg.from, WIDGET_IPC_TOPICS.optionsResult, {
              requestId: payload.requestId,
              options,
            }),
          )
          .catch(() => undefined);
      }),
    );
  }

  return {
    reloadTimelines: (widgetId?: string) =>
      params.ipc.send(shellId, WIDGET_IPC_TOPICS.reloadTimelines, {
        widgetId: widgetId ?? null,
      } satisfies WidgetReloadIpcPayload),
    pushSnapshot: (widgetId: string, data: unknown, instanceId?: string) =>
      params.ipc.send(shellId, WIDGET_IPC_TOPICS.pushSnapshot, {
        widgetId,
        ...(instanceId === undefined ? {} : { instanceId }),
        data,
      } satisfies WidgetSnapshotPushIpcPayload),
    registerWidget: (manifest: WidgetManifest) =>
      params.ipc.send(shellId, WIDGET_IPC_TOPICS.registerWidget, {
        manifest,
      } satisfies WidgetRegisterIpcPayload),
    unregisterWidget: (widgetId: string, options?: { readonly purgeInstances?: boolean }) =>
      params.ipc.send(shellId, WIDGET_IPC_TOPICS.unregisterWidget, {
        widgetId,
        ...(options?.purgeInstances ? { purgeInstances: true } : {}),
      } satisfies WidgetUnregisterIpcPayload),
    dispose: () => {
      for (const stop of stops.splice(0)) stop();
    },
  };
}

function parseConfigField(entry: unknown): WidgetConfigField | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const f = entry as Readonly<Record<string, unknown>>;
  if (typeof f.key !== 'string' || typeof f.label !== 'string') return null;
  const base = {
    key: f.key,
    label: f.label,
    ...(typeof f.description === 'string' ? { description: f.description } : {}),
  };
  if (f.type === 'string') {
    return {
      ...base,
      type: 'string',
      defaultValue: typeof f.defaultValue === 'string' ? f.defaultValue : '',
      ...(typeof f.placeholder === 'string' ? { placeholder: f.placeholder } : {}),
      ...(typeof f.maxLength === 'number' ? { maxLength: f.maxLength } : {}),
    };
  }
  if (f.type === 'boolean') {
    return {
      ...base,
      type: 'boolean',
      defaultValue: typeof f.defaultValue === 'boolean' ? f.defaultValue : false,
    };
  }
  if (f.type === 'number') {
    return {
      ...base,
      type: 'number',
      defaultValue: typeof f.defaultValue === 'number' ? f.defaultValue : 0,
      ...(typeof f.min === 'number' ? { min: f.min } : {}),
      ...(typeof f.max === 'number' ? { max: f.max } : {}),
      ...(typeof f.step === 'number' ? { step: f.step } : {}),
    };
  }
  if (f.type === 'select') {
    const options = Array.isArray(f.options)
      ? f.options.flatMap((opt) => {
          if (typeof opt !== 'object' || opt === null) return [];
          const o = opt as Readonly<Record<string, unknown>>;
          return typeof o.value === 'string' && typeof o.label === 'string'
            ? [{ value: o.value, label: o.label }]
            : [];
        })
      : [];
    return {
      ...base,
      type: 'select',
      defaultValue: typeof f.defaultValue === 'string' ? f.defaultValue : (options[0]?.value ?? ''),
      options,
    };
  }
  if (f.type === 'dynamicOptions' && typeof f.queryKey === 'string' && f.queryKey.trim() !== '') {
    return {
      ...base,
      type: 'dynamicOptions',
      defaultValue: typeof f.defaultValue === 'string' ? f.defaultValue : '',
      queryKey: f.queryKey.trim(),
      ...(typeof f.emptyLabel === 'string' ? { emptyLabel: f.emptyLabel } : {}),
    };
  }
  return null;
}

/** Validates an untrusted `widgets.json` manifest array (from `.app/Contents/Widgets/` or `~/.local/share/yuzu/widgets/`). */
export function parseWidgetManifestList(raw: unknown): readonly WidgetManifest[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'object' &&
        raw !== null &&
        'widgets' in raw &&
        Array.isArray((raw as { widgets: unknown }).widgets)
      ? (raw as { widgets: unknown[] }).widgets
      : [];
  const validFamilies = new Set(['small', 'medium', 'large', 'extraLarge']);
  const out: WidgetManifest[] = [];

  for (const item of list) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    const rec = item as Readonly<Record<string, unknown>>;
    if (
      typeof rec.id !== 'string' ||
      rec.id.trim() === '' ||
      typeof rec.appId !== 'string' ||
      rec.appId.trim() === '' ||
      typeof rec.displayName !== 'string' ||
      rec.displayName.trim() === ''
    ) {
      continue;
    }
    const families = Array.isArray(rec.supportedFamilies)
      ? rec.supportedFamilies.filter(
          (f): f is 'small' | 'medium' | 'large' | 'extraLarge' =>
            typeof f === 'string' && validFamilies.has(f),
        )
      : [];
    if (families.length === 0) continue;

    const rp =
      typeof rec.refreshPolicy === 'object' && rec.refreshPolicy !== null
        ? (rec.refreshPolicy as Readonly<Record<string, unknown>>)
        : {};
    const intervalSeconds =
      typeof rp.intervalSeconds === 'number' &&
      Number.isFinite(rp.intervalSeconds) &&
      rp.intervalSeconds >= 0
        ? rp.intervalSeconds
        : 900;

    const schemaRaw =
      typeof rec.configurationSchema === 'object' && rec.configurationSchema !== null
        ? (rec.configurationSchema as Readonly<Record<string, unknown>>)
        : null;
    const parsedFields: WidgetConfigField[] =
      schemaRaw && Array.isArray(schemaRaw.fields)
        ? schemaRaw.fields.flatMap((entry) => {
            const parsed = parseConfigField(entry);
            return parsed ? [parsed] : [];
          })
        : [];

    out.push({
      id: rec.id.trim(),
      appId: rec.appId.trim(),
      appName:
        typeof rec.appName === 'string' && rec.appName.trim()
          ? rec.appName.trim()
          : rec.appId.trim(),
      displayName: rec.displayName.trim(),
      description: typeof rec.description === 'string' ? rec.description.trim() : '',
      supportedFamilies: families,
      ...(typeof rec.entry === 'string' && rec.entry.trim() ? { entry: rec.entry.trim() } : {}),
      ...(rec.prefersFullColor === true ? { prefersFullColor: true } : {}),
      ...(rec.edgeToEdge === true ? { edgeToEdge: true } : {}),
      refreshPolicy: {
        intervalSeconds,
        ...(typeof rp.pushEnabled === 'boolean' ? { pushEnabled: rp.pushEnabled } : {}),
        ...(typeof rp.throttleWhenHidden === 'boolean'
          ? { throttleWhenHidden: rp.throttleWhenHidden }
          : {}),
      },
      ...(parsedFields.length > 0 ? { configurationSchema: { fields: parsedFields } } : {}),
      ...(Array.isArray(rec.intents)
        ? {
            intents: rec.intents.flatMap((entry) => {
              if (typeof entry !== 'object' || entry === null) return [];
              const e = entry as Readonly<Record<string, unknown>>;
              if (typeof e.id !== 'string' || typeof e.title !== 'string') return [];
              return [
                {
                  id: e.id,
                  title: e.title,
                  ...(typeof e.description === 'string' ? { description: e.description } : {}),
                },
              ];
            }),
          }
        : {}),
    });
  }
  return out;
}
