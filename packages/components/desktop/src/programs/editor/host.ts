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
  exists(path: string): Promise<boolean>;
  write(path: string, data: Uint8Array): Promise<void>;
  move(from: string, to: string): Promise<void>;
  /** Calls `listener` after something in the folder changed; returns unsubscribe. */
  watch?(path: string, listener: () => void): () => void;
}

/** System services needed by Editor (files, clipboard, links, print, optional disk). */
export interface EditorHost {
  readonly open: () => Promise<readonly OpenedDocumentFile[]>;
  /** Null where the person changed their mind; no path where nobody can say what it became. */
  readonly save: (
    name: string,
    bytes: Uint8Array,
    mime: string,
  ) => Promise<{ readonly path?: string } | null>;
  readonly copy: (text: string) => void;
  readonly paste?: () => string | null | Promise<string | null>;
  readonly openLink: (url: string) => void;
  readonly print?: (html: string, title: string) => void;
  readonly disk?: EditorDisk;
  /** `open` and `save` ask with a dialog of the system, so the editor shows none of its own. */
  readonly systemDialogs?: boolean;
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
