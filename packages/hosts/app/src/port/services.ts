/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import type { FileDialogService } from './files.js';
import type { InstanceService, LaunchService, LifecycleService } from './lifecycle.js';
import type { ApplicationMenuService, PowerService, TrayService } from './shell.js';

/** Whether a service works on the running OS and engine, and why not when it does not. */
export type Support =
  { readonly supported: true } | { readonly supported: false; readonly reason: string };

/** Thrown by every call to an unsupported service; services never quietly do nothing. */
export class UnsupportedError extends Error {
  override readonly name = 'UnsupportedError';
  readonly service: ServiceName;
  readonly os: string;
  readonly engine: string;
  readonly reason: string;

  constructor(service: ServiceName, os: string, engine: string, reason: string) {
    super(`${service} is not supported on ${os} (${engine}): ${reason}`);
    this.service = service;
    this.os = os;
    this.engine = engine;
    this.reason = reason;
  }
}

export interface EdgeInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export interface WindowState {
  /** The content size in logical pixels, without the platform title bar. */
  readonly width: number;
  readonly height: number;
  readonly active: boolean;
  readonly fullscreen: boolean;
  readonly maximized: boolean;
  /** Safe area and on-screen keyboard combined. */
  readonly insets: EdgeInsets;
}

export interface WindowService {
  readonly support: Support;
  setTitle(title: string): Promise<void>;
  /** Bring the window forward and focus it. */
  activate(): Promise<void>;
  minimize(): Promise<void>;
  /** The platform's zoom or maximize. */
  zoom(): Promise<void>;
  toggleFullscreen(): Promise<void>;
  state(): Promise<WindowState>;
}

export interface ClipboardService {
  readonly support: Support;
  /** The clipboard's text, or null when it holds none (empty, or an image or files). */
  readText(): Promise<string | null>;
  writeText(text: string): Promise<void>;
}

export interface AppNotification {
  /** Posting the same tag again replaces the earlier notification where the OS allows it. */
  readonly tag: string;
  readonly title: string;
  readonly body?: string;
  /** Buttons; OSes that cannot show them drop them. */
  readonly actions?: ReadonlyArray<{ readonly id: string; readonly label: string }>;
}

export interface NotificationResponse {
  readonly tag: string;
  readonly actionId?: string;
}

export interface NotificationService {
  readonly support: Support;
  notify(notification: AppNotification): Promise<void>;
  dismiss(tag: string): Promise<void>;
  /** Calls `listener` when the reader clicks a notification or an action; returns unsubscribe. */
  onResponse(listener: (response: NotificationResponse) => void): () => void;
}

export interface OpenDialogOptions {
  /** Defaults to true unless `directories` is true. */
  readonly files?: boolean;
  readonly directories?: boolean;
  readonly multiple?: boolean;
  /** The confirm button's label. */
  readonly prompt?: string;
}

export interface SaveDialogOptions {
  readonly title: string;
  readonly defaultName: string;
  readonly defaultDirectory?: string;
  readonly filters?: ReadonlyArray<{
    readonly name: string;
    readonly extensions: readonly string[];
  }>;
}

export interface DialogService {
  /** Support for the OS-path methods; portable files have independent support below. */
  readonly support: Support;
  /** Portable names/bytes API; optional for compatibility with existing custom adapters. */
  readonly files?: FileDialogService;
  /** Paths the reader picked, or null when they cancelled. */
  openPaths(options?: OpenDialogOptions): Promise<readonly string[] | null>;
  /** The path to save to, or null when they cancelled. */
  savePath(options: SaveDialogOptions): Promise<string | null>;
}

/** Secrets in the OS store (Keychain, Credential Manager, Secret Service) under the app's id. */
export interface SecureStorageService {
  readonly support: Support;
  get(account: string): Promise<string | null>;
  set(account: string, secret: string): Promise<void>;
  /** Whether there was a secret to delete. */
  delete(account: string): Promise<boolean>;
}

export type ColorScheme = 'light' | 'dark';

export interface AppearanceService {
  readonly support: Support;
  colorScheme(): Promise<ColorScheme>;
  /** Calls `listener` when the system appearance changes; returns unsubscribe. */
  onChange(listener: (scheme: ColorScheme) => void): () => void;
}

/** One host port: the same calls on every engine, each service saying what it supports. */
export interface AppHost {
  readonly platform: PlatformInfo;
  readonly window: WindowService;
  readonly clipboard: ClipboardService;
  readonly notifications: NotificationService;
  readonly dialogs: DialogService;
  readonly secureStorage: SecureStorageService;
  readonly appearance: AppearanceService;
  readonly lifecycle: LifecycleService;
  readonly instance: InstanceService;
  readonly launch: LaunchService;
  readonly applicationMenu: ApplicationMenuService;
  readonly tray: TrayService;
  readonly power: PowerService;
}

export type ServiceName = Exclude<keyof AppHost, 'platform'>;

export const SERVICE_NAMES: readonly ServiceName[] = [
  'window',
  'clipboard',
  'notifications',
  'dialogs',
  'secureStorage',
  'appearance',
  'lifecycle',
  'instance',
  'launch',
  'applicationMenu',
  'tray',
  'power',
];
