/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ReactNode } from 'react';

/**
 * Developer SDK contracts for YuzuOS / KazumiGX widgets.
 * Renderer-neutral: widgets compose with `@kgx/ui` & `@kgx/ir` primitives so one widget tree
 * runs identically on Browser DOM, KazumiGX WASM, and native Linux YuzuOS.
 */

export const WIDGET_FAMILIES = ['small', 'medium', 'large', 'extraLarge'] as const;
export type WidgetFamily = (typeof WIDGET_FAMILIES)[number];

/** Families permitted inside the Notification Center right-hand vertical stack. */
export const NC_WIDGET_FAMILIES = ['small', 'medium', 'large'] as const;
export type NotificationCenterWidgetFamily = (typeof NC_WIDGET_FAMILIES)[number];

export type WidgetSurface = 'desktop' | 'notificationCenter' | 'gallery';

/** System-wide widget visual appearance policy controlled from Settings -> Desktop & Dock. */
export const WIDGET_STYLES = ['automatic', 'monochrome', 'fullColor'] as const;
export type WidgetStyleMode = (typeof WIDGET_STYLES)[number];

/** Effective resolved visual mode passed to a widget during render. */
export type WidgetRenderingMode = 'fullColor' | 'monochrome';

/** HIG grid dimensions (in base 1×1 widget units & pixels) for each WidgetFamily. */
export interface WidgetFamilyMetrics {
  readonly family: WidgetFamily;
  readonly label: string;
  readonly shortLabel: 'S' | 'M' | 'L' | 'XL';
  /** Span in 1×1 widget grid columns (where 1 widget unit = 2×2 fine grid cells). */
  readonly cols: number;
  /** Span in 1×1 widget grid rows. */
  readonly rows: number;
  /** Base pixel width at 1× scale. */
  readonly width: number;
  /** Base pixel height at 1× scale. */
  readonly height: number;
  /** Whether this family can be placed inside the Notification Center drawer. */
  readonly allowsNotificationCenter: boolean;
}

export const WIDGET_GRID_GAP = 16;
export const WIDGET_CORNER_RADIUS = 32;
export const WIDGET_STANDARD_PADDING = 14;
export const WIDGET_GRAPHIC_PADDING = 0;

export const WIDGET_FAMILY_METRICS: Readonly<Record<WidgetFamily, WidgetFamilyMetrics>> = {
  small: {
    family: 'small',
    label: 'Small',
    shortLabel: 'S',
    cols: 1,
    rows: 1,
    width: 170,
    height: 170,
    allowsNotificationCenter: true,
  },
  medium: {
    family: 'medium',
    label: 'Medium',
    shortLabel: 'M',
    cols: 2,
    rows: 1,
    width: 356,
    height: 170,
    allowsNotificationCenter: true,
  },
  large: {
    family: 'large',
    label: 'Large',
    shortLabel: 'L',
    cols: 2,
    rows: 2,
    width: 356,
    height: 356,
    allowsNotificationCenter: true,
  },
  extraLarge: {
    family: 'extraLarge',
    label: 'Extra Large',
    shortLabel: 'XL',
    cols: 4,
    rows: 2,
    width: 728,
    height: 356,
    allowsNotificationCenter: false,
  },
};

// ── Configuration Schema ────────────────────────────────────────────────────

export type WidgetConfigValue = string | number | boolean;
export type WidgetConfig = Readonly<Record<string, WidgetConfigValue>>;

export interface WidgetSelectOption {
  readonly value: string;
  readonly label: string;
  readonly detail?: string;
}

export interface WidgetConfigFieldBase {
  readonly key: string;
  readonly label: string;
  readonly description?: string;
}

export interface WidgetStringField extends WidgetConfigFieldBase {
  readonly type: 'string';
  readonly defaultValue: string;
  readonly placeholder?: string;
  readonly maxLength?: number;
}

export interface WidgetBooleanField extends WidgetConfigFieldBase {
  readonly type: 'boolean';
  readonly defaultValue: boolean;
}

export interface WidgetNumberField extends WidgetConfigFieldBase {
  readonly type: 'number';
  readonly defaultValue: number;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
}

export interface WidgetSelectField extends WidgetConfigFieldBase {
  readonly type: 'select';
  readonly defaultValue: string;
  readonly options: readonly WidgetSelectOption[];
}

export interface WidgetDynamicOptionsField extends WidgetConfigFieldBase {
  readonly type: 'dynamicOptions';
  readonly defaultValue: string;
  /** Provider query key passed to `loadOptions(queryKey)` or IPC `widget.options.query`. */
  readonly queryKey: string;
  readonly emptyLabel?: string;
}

export type WidgetConfigField =
  | WidgetStringField
  | WidgetBooleanField
  | WidgetNumberField
  | WidgetSelectField
  | WidgetDynamicOptionsField;

export interface WidgetConfigurationSchema {
  readonly fields: readonly WidgetConfigField[];
}

// ── Intents, Timelines, Manifest & Provider ─────────────────────────────────

export interface WidgetIntentDescriptor {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
}

export interface WidgetRefreshPolicy {
  /** Minimum scheduled refresh interval in seconds (`0` disables periodic polling). */
  readonly intervalSeconds: number;
  /** Whether the host app pushes updates via `WidgetCenter.reloadTimelines`. */
  readonly pushEnabled?: boolean;
  /** Whether updates pause when occluded, locked, or in low-power mode (defaults to `true`). */
  readonly throttleWhenHidden?: boolean;
}

export interface WidgetManifest {
  readonly id: string;
  readonly appId: string;
  readonly appName: string;
  readonly displayName: string;
  readonly description: string;
  readonly supportedFamilies: readonly WidgetFamily[];
  /** Module/bundle entry path for external `.app` bundle widgets. */
  readonly entry?: string;
  readonly refreshPolicy: WidgetRefreshPolicy;
  /** Optional hint for photo/media widgets that look best in full color when allowed. */
  readonly prefersFullColor?: boolean;
  /** Uses 11px edge-to-edge padding instead of 16px standard padding. */
  readonly edgeToEdge?: boolean;
  readonly configurationSchema?: WidgetConfigurationSchema;
  readonly intents?: readonly WidgetIntentDescriptor[];
}

export interface TimelineEntry<TData = unknown> {
  /** Unix timestamp (ms) when this snapshot becomes active. */
  readonly date: number;
  readonly data: TData;
  readonly relevance?: number;
}

export type TimelineReloadPolicy = 'atEnd' | 'after' | 'never';

export interface WidgetTimeline<TData = unknown> {
  readonly entries: readonly TimelineEntry<TData>[];
  readonly policy: TimelineReloadPolicy;
  /** Target timestamp (ms) when `policy === 'after'`. */
  readonly reloadAfter?: number;
}

export interface ActionIntentRequest {
  readonly widgetId: string;
  readonly instanceId: string;
  readonly intentId: string;
  readonly payload?: Readonly<Record<string, WidgetConfigValue>>;
  readonly config: WidgetConfig;
}

export interface ActionIntentResult {
  readonly ok: boolean;
  /** Optional message if the intent rejected or needs feedback. */
  readonly message?: string;
  /** Defaults to `true`: immediately reloads this widget's timeline after intent completion. */
  readonly reloadTimeline?: boolean;
}

export interface WidgetRenderContext<TData = unknown, TConfig extends WidgetConfig = WidgetConfig> {
  readonly instanceId: string;
  readonly widgetId: string;
  readonly family: WidgetFamily;
  readonly surface: WidgetSurface;
  readonly renderingMode: WidgetRenderingMode;
  /** Wallpaper-derived accent/tint CSS color string for monochrome glass tinting. */
  readonly tintColor: string;
  readonly dark: boolean;
  readonly config: TConfig;
  readonly data: TData;
  readonly now: number;
  /** Launches or focuses the host app at a specific deep-link URI (e.g. `yuzu:note/<id>`). */
  readonly openDeepLink: (uri?: string) => void;
  /** Runs a background Action Intent without launching or focusing the host app window. */
  readonly runIntent: (
    intentId: string,
    payload?: Readonly<Record<string, WidgetConfigValue>>,
  ) => Promise<ActionIntentResult>;
}

/**
 * Runtime provider implemented by built-in or third-party `.app` widgets.
 * Separates timeline data production, background Action Intents, dynamic config options, and UI.
 */
export interface WidgetProvider<TData = unknown, TConfig extends WidgetConfig = WidgetConfig> {
  readonly manifest: WidgetManifest;
  /** Synchronous placeholder data shown immediately while the first timeline loads or on fault. */
  placeholder(family: WidgetFamily, config: TConfig): TData;
  /** Produces one or more upcoming timeline snapshots to minimize wakeups and CPU usage. */
  getTimeline(params: {
    readonly family: WidgetFamily;
    readonly config: TConfig;
    readonly now: number;
  }): WidgetTimeline<TData> | Promise<WidgetTimeline<TData>>;
  /** Optional live subscription hook (e.g. for local stores) triggering timeline invalidation. */
  subscribe?(onInvalidate: () => void): () => void;
  /** Resolves dynamic picker options (e.g. Notes folders, Weather cities, Calendars). */
  loadOptions?(
    queryKey: string,
  ): Promise<readonly WidgetSelectOption[]> | readonly WidgetSelectOption[];
  /** Executes interactive controls (buttons/toggles) in the background without opening the app. */
  performIntent?(request: ActionIntentRequest): Promise<ActionIntentResult> | ActionIntentResult;
  /** Renders the widget UI using KazumiGX `@kgx/ui` primitives. */
  render(context: WidgetRenderContext<TData, TConfig>): ReactNode;
}

/** Public widget control surface exposed to host apps and IPC bridges. */
export interface WidgetCenter {
  reloadTimelines(widgetId?: string): void;
  reloadAllTimelines(): void;
  getCurrentConfigurations(): readonly WidgetInstanceSnapshot[];
}

export interface WidgetInstanceSnapshot {
  readonly instanceId: string;
  readonly widgetId: string;
  readonly surface: 'desktop' | 'notificationCenter';
  readonly family: WidgetFamily;
  readonly screenId?: string;
  readonly col?: number;
  readonly row?: number;
  readonly order?: number;
  readonly config: WidgetConfig;
}

/** Produces default validated configuration values from a widget's `ConfigurationSchema`. */
export function defaultWidgetConfig(schema?: WidgetConfigurationSchema): WidgetConfig {
  if (!schema) return {};
  const out: Record<string, WidgetConfigValue> = {};
  for (const field of schema.fields) out[field.key] = field.defaultValue;
  return out;
}

/** Validates and normalizes an untrusted persisted config object against a widget's schema. */
export function normalizeWidgetConfig(
  raw: unknown,
  schema?: WidgetConfigurationSchema,
): WidgetConfig {
  const defaults = defaultWidgetConfig(schema);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return defaults;
  if (!schema) {
    const plain: Record<string, WidgetConfigValue> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') plain[k] = v;
    }
    return plain;
  }
  const src = raw as Readonly<Record<string, unknown>>;
  const out: Record<string, WidgetConfigValue> = { ...defaults };
  for (const field of schema.fields) {
    const val = src[field.key];
    if (field.type === 'boolean' && typeof val === 'boolean') {
      out[field.key] = val;
    } else if (field.type === 'number' && typeof val === 'number' && Number.isFinite(val)) {
      const lo = field.min ?? -Infinity;
      const hi = field.max ?? Infinity;
      out[field.key] = Math.max(lo, Math.min(hi, val));
    } else if (field.type === 'string' && typeof val === 'string') {
      out[field.key] = field.maxLength ? val.slice(0, field.maxLength) : val;
    } else if (field.type === 'select' && typeof val === 'string') {
      if (field.options.some((opt) => opt.value === val)) out[field.key] = val;
    } else if (field.type === 'dynamicOptions' && typeof val === 'string') {
      out[field.key] = val.slice(0, 200);
    }
  }
  return out;
}
