/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** A file opened from the host computer or virtual disk. */
export interface OpenedDocumentFile {
  readonly name: string;
  readonly path?: string;
  readonly mime: string;
  readonly bytes: Uint8Array;
}

export interface DiskPlace {
  readonly id: string;
  readonly label: string;
  readonly path: string;
  readonly icon: 'home' | 'monitor' | 'file' | 'download';
}

export interface DiskEntry {
  readonly path: string;
  readonly name: string;
  readonly kind: 'file' | 'folder';
  readonly size?: number;
  readonly modified?: number;
}

/** Structural filesystem port so Editor works over YuzuHost virtual disk or native Linux FS. */
export interface EditorDisk {
  readonly places: readonly DiskPlace[];
  list(folder: string): Promise<readonly DiskEntry[]>;
  read(path: string): Promise<Uint8Array>;
  write(path: string, data: Uint8Array): Promise<void>;
  watch?(path: string, listener: () => void): () => void;
}

/** System services needed by Editor (files, clipboard, links, print, optional disk). */
export interface EditorHost {
  readonly open: () => Promise<readonly OpenedDocumentFile[]>;
  readonly save: (name: string, bytes: Uint8Array, mime: string) => Promise<void>;
  readonly copy: (text: string) => void;
  readonly paste?: () => string | null;
  readonly openLink: (url: string) => void;
  readonly print?: (html: string) => void;
  readonly disk?: EditorDisk;
}

export const EDITOR_ACCEPT = [
  '.txt',
  '.md',
  '.markdown',
  '.mdx',
  '.rtf',
  '.doc',
  '.docx',
  '.odt',
  '.html',
  '.htm',
  '.xml',
  '.svg',
  '.json',
  '.jsonc',
  '.yaml',
  '.yml',
  '.toml',
  '.ini',
  '.env',
  '.csv',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.rs',
  '.go',
  '.c',
  '.h',
  '.cpp',
  '.hpp',
  '.java',
  '.kt',
  '.swift',
  '.cs',
  '.rb',
  '.php',
  '.css',
  '.scss',
  '.sql',
  '.sh',
  '.bash',
  '.zsh',
  '.lua',
  '.zig',
  '.wgsl',
  '.glsl',
  'text/*',
  'application/rtf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text',
  'application/json',
].join(',');

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}
