/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppHost, Support } from '@kgx/app';
import type { FsService } from './fs.js';

/** Thrown by every call to a service that a host does not have. */
export class MissingServiceError extends Error {
  override readonly name = 'MissingServiceError';

  constructor(
    readonly service: YuzuServiceName,
    readonly reason: string,
  ) {
    super(`${service} is not there: ${reason}`);
  }
}

/** What can be kept and sent: the values of JSON. */
export type Plain =
  null | boolean | number | string | readonly Plain[] | { readonly [key: string]: Plain };

/** The settings of a program. Another program cannot see them. */
export interface SettingsService {
  readonly support: Support;
  get(key: string): Promise<Plain | undefined>;
  /** Without a value the setting is forgotten. */
  set(key: string, value: Plain | undefined): Promise<void>;
  /** Also for changes from another window of the program; returns unsubscribe. */
  onChange(listener: (key: string, value: Plain | undefined) => void): () => void;
}

/** What the icon of the program shows. Its menus go to `applicationMenu`. */
export interface DockService {
  readonly support: Support;
  /** A few letters, or null for none. */
  setBadge(text: string | null): Promise<void>;
  /** From 0 to 1, or null when nothing is going on. */
  setProgress(part: number | null): Promise<void>;
}

export interface IpcMessage {
  /** The program that sent it, as the host knows it and not as the sender says. */
  readonly from: string;
  readonly topic: string;
  readonly data: Plain;
}

/** Messages between programs that run. */
export interface IpcService {
  readonly support: Support;
  /** Whether the program runs and listens to the topic. */
  send(to: string, topic: string, data: Plain): Promise<boolean>;
  on(topic: string, listener: (message: IpcMessage) => void): () => void;
}

export interface AppInfo {
  readonly id: string;
  readonly name: string;
  readonly version?: string;
  readonly categories: readonly string[];
  /** The kinds of files it opens: `text/plain`, or `image/*` for all of a sort. */
  readonly opens: readonly string[];
  /** A part of the system, which cannot be removed. */
  readonly system: boolean;
}

export interface RegistryService {
  readonly support: Support;
  list(): Promise<readonly AppInfo[]>;
  /**
   * Starts the program or brings it to the front, and gives it the files. In the place of its name
   * there may be the path of a bundle that is not installed.
   */
  open(id: string, files?: readonly string[]): Promise<void>;
  /** Asks the person, and removes the program when they agree. It does not wait for the answer. */
  remove(id: string): Promise<void>;
  onChange(listener: () => void): () => void;
}

export interface AssociationsService {
  readonly support: Support;
  /** The kind of a file by its name; `application/octet-stream` for one that is not known. */
  typeOf(path: string): Promise<string>;
  /** The programs that open such files, the one that the person chose first. */
  appsFor(type: string): Promise<readonly AppInfo[]>;
  /** Without a program the choice is forgotten. */
  choose(type: string, app: string | undefined): Promise<void>;
}

export interface SystemDialogField {
  readonly id: string;
  readonly label?: string;
  readonly placeholder?: string;
  readonly kind?: 'text' | 'password';
  readonly defaultValue?: string;
}

export interface SystemDialogAction {
  readonly id: string;
  readonly label: string;
  readonly variant?: 'primary' | 'secondary' | 'destructive';
}

/** Floating system dialog presented by the shell independently of any calling app window. */
export interface SystemDialogRequest {
  readonly title: string;
  readonly description?: string;
  readonly fields?: readonly SystemDialogField[];
  readonly actions?: readonly SystemDialogAction[];
  readonly dismissible?: boolean;
}

export interface SystemDialogResponse {
  /** Chosen action id, or `null` when dismissed or cancelled. */
  readonly action: string | null;
  /** Final values of each requested field keyed by `field.id`. */
  readonly values: Readonly<Record<string, string>>;
}

/** OS-level system dialog service presented by the shell outside app window bounds. */
export interface SystemDialogService {
  readonly support: Support;
  present(request: SystemDialogRequest): Promise<SystemDialogResponse>;
}

/** All that a program of the system gets from outside. */
export interface YuzuHost extends AppHost {
  readonly appId: string;
  readonly fs: FsService;
  readonly settings: SettingsService;
  readonly dock: DockService;
  readonly ipc: IpcService;
  readonly registry: RegistryService;
  readonly associations: AssociationsService;
  readonly systemDialogs: SystemDialogService;
}

export type YuzuServiceName = Exclude<keyof YuzuHost, keyof AppHost | 'appId'>;

export const YUZU_SERVICE_NAMES: readonly YuzuServiceName[] = [
  'fs',
  'settings',
  'dock',
  'ipc',
  'registry',
  'associations',
  'systemDialogs',
];
