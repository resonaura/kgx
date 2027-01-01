/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import type { AppleAccount } from '../sync/index.js';
import type { EditorDisk } from '../editor/host.js';

/** A file that a person chose, as a data URL. */
export interface OpenedFile {
  readonly name: string;
  readonly mime: string;
  readonly size: number;
  readonly data: string;
}

/** What the program needs of the system it runs on. */
export interface NotesHost {
  /** Asks for files; an empty list when the person chose none. */
  readonly open: (what: 'text' | 'any') => Promise<readonly OpenedFile[]>;
  /** Gives the person a file. */
  readonly save: (name: string, data: string) => Promise<void>;
  readonly copy: (text: string) => void;
  /** Reads the clipboard. Left out where pasted text comes in by the keyboard only. */
  readonly paste?: () => string | null | Promise<string | null>;
  readonly openLink: (url: string) => void;
  /** Left out where nothing prints. */
  readonly print?: (html: string, title: string) => void;
  /** Optional shared disk where notes are mirrored as `.md` files in `/Notes`. */
  readonly disk?: EditorDisk;
  /** Explicit folder path for shared `.md` notes (defaults to `<home>/Notes`). */
  readonly notesFolder?: string;
  /** Opens a mirrored `.md` note path directly inside the system `Editor` app. */
  readonly openInEditor?: (path: string) => void;
  /** Opens an embedded attachment (PDF, document, audio, image) with the system viewer/handler. */
  readonly openFile?: (name: string, data: string) => Promise<void>;
  /** Persists external sync cursors (such as iCloud Notes `syncToken`) across restarts. */
  readonly syncState?: StorePort;
  /** The Apple Account of the system, whose notes are shown here too. */
  readonly apple?: AppleAccount;
}

/** A text as a file. */
export function textData(mime: string, text: string): string {
  let bytes = '';
  for (const byte of new TextEncoder().encode(text)) bytes += String.fromCharCode(byte);
  return `data:${mime};charset=utf-8;base64,${btoa(bytes)}`;
}

/** The bytes of a data URL. */
export function dataBytes(data: string): Uint8Array<ArrayBuffer> {
  const [head = '', body = ''] = data.split(/,(.*)/s);
  if (!head.endsWith(';base64')) return new TextEncoder().encode(decodeURIComponent(body));
  return Uint8Array.from(atob(body), (letter) => letter.charCodeAt(0));
}

export const dataText = (data: string): string => new TextDecoder().decode(dataBytes(data));
