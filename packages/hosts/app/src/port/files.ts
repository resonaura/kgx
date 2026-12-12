/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import {
  UnsupportedError,
  type AppHost,
  type SaveDialogOptions,
  type Support,
} from './services.js';

export interface OpenFilesOptions {
  readonly multiple?: boolean;
  readonly prompt?: string;
}

/** A snapshot of one file explicitly selected by the reader. No OS path is exposed. */
export interface PickedFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

export interface SavedFile {
  readonly name: string;
}

/** Portable file dialogs, including browsers that cannot return absolute OS paths. */
export interface FileDialogService {
  readonly openSupport: Support;
  readonly saveSupport: Support;
  /** Reads selected files completely into memory. Null when the picker is cancelled. */
  open(options?: OpenFilesOptions): Promise<readonly PickedFile[] | null>;
  /** Snapshots bytes at the call, selects a destination, and resolves after writing completes. */
  save(options: SaveDialogOptions, bytes: Uint8Array): Promise<SavedFile | null>;
}

export function unavailableFileDialogs(platform: PlatformInfo, reason: string): FileDialogService {
  const reject = (): Promise<never> =>
    Promise.reject(new UnsupportedError('dialogs', platform.os, platform.engine, reason));
  return {
    openSupport: { supported: false, reason },
    saveSupport: { supported: false, reason },
    open: reject,
    save: reject,
  };
}

/** Also accepts existing/custom adapters written before portable file dialogs were added. */
export function fileDialogs(host: AppHost): FileDialogService {
  return (
    host.dialogs.files ??
    unavailableFileDialogs(host.platform, 'this app adapter does not expose portable file dialogs')
  );
}
