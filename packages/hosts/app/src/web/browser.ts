/* SPDX-License-Identifier: Apache-2.0. */
import type { WebNotificationApi, WebNotificationWorker } from './notice.js';

export interface WebClipboard {
  read(): Promise<
    readonly { readonly types: readonly string[]; getType(type: string): Promise<Blob> }[]
  >;
  writeText(text: string): Promise<void>;
}

export interface WebMediaQuery {
  readonly matches: boolean;
  addEventListener?(type: 'change', listener: (event: { matches: boolean }) => void): void;
  removeEventListener?(type: 'change', listener: (event: { matches: boolean }) => void): void;
  addListener?(listener: (event: { matches: boolean }) => void): void;
  removeListener?(listener: (event: { matches: boolean }) => void): void;
}

export interface WebWritable {
  write(bytes: Uint8Array<ArrayBuffer>): Promise<void>;
  close(): Promise<void>;
  abort(reason?: unknown): Promise<void>;
}

/** File System Access pickers, still missing from some DOM type libraries. */
export interface WebFilePickers {
  showOpenFilePicker?(options: { multiple: boolean }): Promise<
    readonly {
      getFile(): Promise<{ readonly name: string; arrayBuffer(): Promise<ArrayBuffer> }>;
    }[]
  >;
  showSaveFilePicker?(options: {
    suggestedName: string;
    types?: {
      description: string;
      accept: Record<string, string[]>;
    }[];
  }): Promise<{ readonly name: string; createWritable(): Promise<WebWritable> }>;
}

/** Injectable browser boundary. Defaults to APIs in the current window, without permission prompts. */
export interface WebEnvironment {
  readonly secureContext: boolean;
  readonly clipboard?: WebClipboard;
  readonly Notification?: WebNotificationApi;
  readonly matchMedia?: (query: string) => WebMediaQuery;
  readonly pickers?: WebFilePickers;
  readonly document?: Document;
  readonly userActivation?: { readonly isActive: boolean };
}

export interface WebAppOptions {
  readonly appId: string;
  readonly environment?: WebEnvironment;
  /** The app owns registration. Required for notifications on mobile browsers. */
  readonly serviceWorker?: WebNotificationWorker;
}

export function browserEnvironment(): WebEnvironment {
  if (typeof window === 'undefined') return { secureContext: false };
  // Optional experimental picker methods are feature-tested before use.
  const pickers = window as Window & WebFilePickers;
  return {
    secureContext: window.isSecureContext,
    clipboard: window.navigator.clipboard,
    Notification: typeof Notification === 'undefined' ? undefined : Notification,
    matchMedia:
      typeof window.matchMedia === 'function' ? window.matchMedia.bind(window) : undefined,
    pickers,
    document: window.document,
    userActivation: window.navigator.userActivation,
  };
}
