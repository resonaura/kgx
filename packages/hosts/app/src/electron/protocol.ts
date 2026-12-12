/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import type { OpenFilesOptions } from '../port/files.js';
import type {
  AppNotification,
  ColorScheme,
  NotificationResponse,
  OpenDialogOptions,
  SaveDialogOptions,
  ServiceName,
  Support,
} from '../port/services.js';

export interface AppArguments {
  'window.setTitle': [string];
  'window.activate': [];
  'window.minimize': [];
  'window.zoom': [];
  'window.toggleFullscreen': [];
  'window.state': [];
  'clipboard.readText': [];
  'clipboard.writeText': [string];
  'notifications.notify': [AppNotification];
  'notifications.dismiss': [string];
  'dialogs.openPaths': [OpenDialogOptions?];
  'dialogs.savePath': [SaveDialogOptions];
  'files.open': [OpenFilesOptions?];
  'files.save': [SaveDialogOptions, Uint8Array];
  'secureStorage.get': [string];
  'secureStorage.set': [string, string];
  'secureStorage.delete': [string];
  'appearance.colorScheme': [];
}

export type AppRequest = {
  [K in keyof AppArguments]: { readonly op: K; readonly args: AppArguments[K] };
}[keyof AppArguments];

export interface AppDescription {
  readonly platform: PlatformInfo;
  readonly support: Readonly<Record<ServiceName, Support>>;
  /** Absent on older servers; clients report portable files unsupported then. */
  readonly files?: { readonly openSupport: Support; readonly saveSupport: Support };
}

export type AppReply =
  | { readonly ok: true; readonly value: unknown }
  | {
      readonly ok: false;
      readonly message: string;
      readonly unsupported?: {
        readonly service: ServiceName;
        readonly os: string;
        readonly engine: string;
        readonly reason: string;
      };
    };

export type AppEvent =
  | { readonly type: 'notification'; readonly value: NotificationResponse }
  | { readonly type: 'appearance'; readonly value: ColorScheme };

/** Only fixed operations cross the preload; IPC itself is never exposed. */
export interface ElectronAppBridge {
  describe(): Promise<AppDescription>;
  invoke(request: AppRequest): Promise<AppReply>;
  onEvent(listener: (event: AppEvent) => void): () => void;
}

export interface ElectronAppChannels {
  readonly describe: string;
  readonly invoke: string;
  readonly event: string;
}

/** Use a unique prefix per window, as with @kgx/host-electron's hostChannels. */
export function electronAppChannels(prefix = 'kgx:app'): ElectronAppChannels {
  return { describe: `${prefix}:describe`, invoke: `${prefix}:invoke`, event: `${prefix}:event` };
}
