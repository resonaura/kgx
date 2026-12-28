/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Screen } from '@kgx/spaces';
import type { Port, StorePort } from '../../core/ports.js';
import type {
  ActionIntentResult,
  WidgetCenter,
  WidgetConfig,
  WidgetConfigValue,
  WidgetFamily,
  WidgetManifest,
  WidgetProvider,
  WidgetSelectOption,
} from '../sdk/types.js';
import type { WidgetIpcTransport } from '../sdk/ipc.js';

export interface DesktopWidgetInstance {
  readonly instanceId: string;
  readonly widgetId: string;
  readonly surface: 'desktop';
  readonly family: WidgetFamily;
  readonly screenId: string;
  readonly col: number;
  readonly row: number;
  readonly config: WidgetConfig;
}

export interface NotificationWidgetInstance {
  readonly instanceId: string;
  readonly widgetId: string;
  readonly surface: 'notificationCenter';
  readonly family: 'small' | 'medium' | 'large';
  readonly order: number;
  readonly config: WidgetConfig;
}

export type WidgetInstance = DesktopWidgetInstance | NotificationWidgetInstance;

export interface WidgetRuntimeEntry {
  readonly data: unknown;
  readonly updatedAt: number;
  readonly loading: boolean;
  readonly error?: string;
}

export interface WidgetsState {
  readonly manifests: readonly WidgetManifest[];
  readonly instances: readonly WidgetInstance[];
  readonly runtime: Readonly<Record<string, WidgetRuntimeEntry>>;
  readonly throttled: boolean;
  readonly version: number;
}

/** Shell port managing widgets across Desktop, Notification Center, and Edit Gallery. */
export interface WidgetsPort extends Port<WidgetsState>, WidgetCenter {
  providerOf(widgetId: string): WidgetProvider | undefined;
  register(provider: WidgetProvider): () => void;
  unregister(widgetId: string, options?: { readonly purgeInstances?: boolean }): void;
  unregisterApp(appId: string, options?: { readonly purgeInstances?: boolean }): void;
  addWidget(params: {
    readonly widgetId: string;
    readonly family: WidgetFamily;
    readonly surface: 'desktop' | 'notificationCenter';
    readonly screen?: Screen;
    readonly preferredCol?: number;
    readonly preferredRow?: number;
    readonly config?: WidgetConfig;
  }): WidgetInstance | null;
  moveDesktopWidget(params: {
    readonly instanceId: string;
    readonly screen: Screen;
    readonly x: number;
    readonly y: number;
  }): void;
  moveToDesktop(params: {
    readonly instanceId: string;
    readonly screen: Screen;
    readonly x: number;
    readonly y: number;
  }): void;
  moveToNotificationCenter(instanceId: string, insertIndex?: number): void;
  reorderNotificationCenter(instanceId: string, targetIndex: number): void;
  resizeWidget(instanceId: string, family: WidgetFamily, screen?: Screen): void;
  updateConfig(instanceId: string, patch: Partial<WidgetConfig>): void;
  removeWidget(instanceId: string): void;
  runIntent(
    instanceId: string,
    intentId: string,
    payload?: Readonly<Record<string, WidgetConfigValue>>,
  ): Promise<ActionIntentResult>;
  loadConfigOptions(widgetId: string, queryKey: string): Promise<readonly WidgetSelectOption[]>;
  setThrottled(reason: string, active: boolean): void;
  dispose(): void;
}

export interface WidgetManagerOptions {
  readonly store?: StorePort;
  readonly initial?: readonly WidgetInstance[];
  readonly ipc?: WidgetIpcTransport;
  readonly now?: () => number;
}

export const DEFAULT_WIDGET_SCREEN: Screen = {
  id: 'main',
  frame: { x: 0, y: 0, width: 1440, height: 900 },
  insets: { top: 28, bottom: 78, left: 0, right: 0 },
  scale: 1,
};
