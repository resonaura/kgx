/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { EditorDisk } from '../../editor/host.js';
import { readMarkdown, writeMarkdown } from '../text/markdown.js';
import { blockText } from '../text/runs.js';
import { textBlock, type Block } from '../text/types.js';
import * as change from './change.js';
import type { NotesStore } from './store.js';
import { FIRST_FOLDER, type Attachment, type Library, type Note } from './types.js';
import { titleOf } from './view.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface ParsedNoteFile {
  readonly id?: string;
  readonly folder?: string;
  readonly pinned?: boolean;
  readonly source?: string;
  readonly externalId?: string;
  readonly blocks: readonly Block[];
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

/** Sanitizes a note title into a filesystem-safe `.md` filename. */
export function safeNoteFilename(title: string, fallbackId: string): string {
  const clean = title
    .replaceAll(/[/\\:*?"<>|\p{Cc}]/gu, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 72);
  return `${clean || `Note-${fallbackId.slice(0, 8)}`}.md`;
}

const yamlEscape = (value: string): string =>
  /[:#[\]{}&*!|>'"%@`\n]/.test(value) ? JSON.stringify(value) : value;

/**
 * Serializes an unlocked note into clean standard Markdown with lightweight YAML frontmatter
 * so it can be opened and edited seamlessly in `Editor`, `Files`, `Obsidian`, or `ResoMD`.
 */
export function serializeNoteMarkdownFile(
  note: Note,
  folderName: string,
  files: Readonly<Record<string, Attachment>>,
  meta?: { readonly source?: string; readonly externalId?: string },
): string {
  const nameOf = (fileId: string): string => files[fileId]?.name ?? 'File';
  const header: string[] = [
    '---',
    `id: ${yamlEscape(note.id)}`,
    `folder: ${yamlEscape(folderName)}`,
  ];
  if (note.pinned) header.push('pinned: true');
  if (meta?.source) header.push(`source: ${yamlEscape(meta.source)}`);
  if (meta?.externalId) header.push(`externalId: ${yamlEscape(meta.externalId)}`);
  header.push('---', '');
  const body = writeMarkdown(note.blocks, nameOf);
  return `${header.join('\n')}${body}`;
}

function unquoteYaml(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    try {
      return trimmed.startsWith('"') ? (JSON.parse(trimmed) as string) : trimmed.slice(1, -1);
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

/** Parses a Markdown file (with optional YAML frontmatter) into Notes blocks and metadata. */
export function parseMarkdownNoteFile(raw: string, fallbackTitle: string): ParsedNoteFile {
  const normalized = raw.replaceAll('\r\n', '\n');
  let body = normalized;
  let id: string | undefined;
  let folder: string | undefined;
  let pinned: boolean | undefined;
  let source: string | undefined;
  let externalId: string | undefined;

  const match = FRONTMATTER.exec(normalized);
  if (match?.[1] !== undefined) {
    body = normalized.slice(match[0].length);
    for (const line of match[1].split('\n')) {
      const colon = line.indexOf(':');
      if (colon <= 0) continue;
      const key = line.slice(0, colon).trim().toLowerCase();
      const value = unquoteYaml(line.slice(colon + 1));
      if (!value) continue;
      if (key === 'id') id = value;
      else if (key === 'folder') folder = value;
      else if (key === 'pinned') pinned = value === 'true';
      else if (key === 'source') source = value;
      else if (key === 'externalid') externalId = value;
    }
  }

  let blocks = readMarkdown(body);
  const first = blocks[0];
  const hasHeading = first?.type === 'text' && first.kind === 'title';
  const isEmpty =
    blocks.length === 0 ||
    (blocks.length === 1 && first?.type === 'text' && first.runs.length === 0);
  if (isEmpty) {
    blocks = [textBlock('title', fallbackTitle)];
  } else if (!hasHeading && fallbackTitle.trim() !== '') {
    blocks = [textBlock('title', fallbackTitle), ...blocks];
  }

  return {
    ...(id ? { id } : {}),
    ...(folder ? { folder } : {}),
    ...(pinned !== undefined ? { pinned } : {}),
    ...(source ? { source } : {}),
    ...(externalId ? { externalId } : {}),
    blocks,
  };
}

const FILE_LINE = /^!\[(.*)\]\(.*\)$/;

/**
 * Markdown only names the files of a note. Here the ones that the library has become files again,
 * as large as they were in the note.
 */
function withFiles(
  blocks: readonly Block[],
  note: Pick<Note, 'blocks'> | undefined,
  { files }: Pick<Library, 'files'>,
): readonly Block[] {
  const own = note?.blocks.flatMap((block) => (block.type === 'file' ? [block] : [])) ?? [];
  let found = false;
  const next = blocks.map((block): Block => {
    const name = FILE_LINE.exec(blockText(block))?.[1];
    if (name === undefined) return block;
    const at = own.findIndex(({ file }) => files[file]?.name === name);
    const [before] = at < 0 ? [] : own.splice(at, 1);
    const file = before?.file ?? Object.values(files).find((one) => one.name === name)?.id;
    if (file === undefined) return block;
    found = true;
    return before ?? { id: block.id, type: 'file', file, small: false };
  });
  return found ? next : blocks;
}

const isMarkdownPath = (name: string): boolean => /\.(md|markdown)$/i.test(name);
const stemOf = (name: string): string => name.replace(/\.(md|markdown)$/i, '');

function folderNameOf(library: Library, folderId: string): string {
  return library.folders.find((f) => f.id === folderId)?.name ?? 'Notes';
}

function ensureFolder(library: Library, name: string | undefined): readonly [Library, string] {
  if (!name || name.trim() === '') return [library, FIRST_FOLDER];
  const clean = name.trim();
  const existing = library.folders.find(
    (f) => !f.rule && f.name.toLowerCase() === clean.toLowerCase(),
  );
  if (existing) return [library, existing.id];
  return change.addFolder(library, clean);
}

export interface NotesFolderSyncOptions {
  readonly store: NotesStore;
  readonly disk: EditorDisk;
  readonly root: string;
  readonly now?: () => number;
  readonly debounceMs?: number;
}

/**
 * Bidirectional sync bridge between `NotesStore` and a dedicated `/Notes` folder on `EditorDisk`.
 * Every unlocked note is mirrored as a standard `.md` file so `Editor`, `Files`, `Obsidian`, and
 * `Notes` operate seamlessly on the exact same documents without echo loops.
 */
export class NotesFolderSync {
  private readonly store: NotesStore;
  private readonly disk: EditorDisk;
  readonly root: string;
  private readonly now: () => number;
  private readonly debounceMs: number;
  private readonly notePaths = new Map<string, string>();
  private readonly writtenHashes = new Map<string, string>();
  private unsubStore: (() => void) | null = null;
  private unsubWatch: (() => void) | null = null;
  private writeTimer: ReturnType<typeof setTimeout> | null = null;
  private syncingFromDisk = false;
  private disposed = false;

  constructor(options: NotesFolderSyncOptions) {
    this.store = options.store;
    this.disk = options.disk;
    this.root = options.root.replace(/\/+$/, '');
    this.now = options.now ?? Date.now;
    this.debounceMs = options.debounceMs ?? 250;
  }

  private async ensureWatch(): Promise<void> {
    if (this.unsubWatch || !this.disk.watch || this.disposed) return;
    try {
      if (await this.disk.exists(this.root)) {
        this.unsubWatch = this.disk.watch(this.root, () => {
          if (!this.disposed) void this.syncFromDisk();
        });
      }
    } catch {
      // Folder may not exist on a minimal host yet; mirror on writes without reporting watch ENOENT.
    }
  }

  /** Starts bidirectional sync: imports existing `.md` files, mirrors notes to disk, and watches both. */
  async start(): Promise<void> {
    if (this.disposed) return;
    await this.syncFromDisk();
    await this.syncToDisk();
    if (this.disposed) return;

    this.unsubStore = this.store.subscribe(() => {
      if (this.syncingFromDisk || this.disposed) return;
      if (this.writeTimer) clearTimeout(this.writeTimer);
      this.writeTimer = setTimeout(() => {
        this.writeTimer = null;
        void this.syncToDisk();
      }, this.debounceMs);
    });

    await this.ensureWatch();
  }

  /** Ensures a single note is written to `/Notes` immediately and returns its `.md` disk path. */
  async pathForNote(noteId: string): Promise<string | null> {
    const library = this.store.state();
    const note = library.notes.find((n) => n.id === noteId);
    if (!note || note.sealed || note.deleted !== undefined) return null;
    await this.syncToDisk();
    return this.notePaths.get(noteId) ?? null;
  }

  /** Mirrors all unlocked, non-deleted notes from `NotesStore` to `.md` files in `root`. */
  async syncToDisk(): Promise<void> {
    if (this.disposed) return;
    const library = this.store.state();
    const usedNames = new Set<string>();
    const active = library.notes.filter((n) => !n.sealed && n.deleted === undefined);

    for (const note of active) {
      let filename = safeNoteFilename(titleOf(note), note.id);
      if (usedNames.has(filename.toLowerCase())) {
        const stem = stemOf(filename);
        filename = `${stem} (${note.id.slice(0, 6)}).md`;
      }
      usedNames.add(filename.toLowerCase());
      const nextPath = `${this.root}/${filename}`;
      const content = serializeNoteMarkdownFile(
        note,
        folderNameOf(library, note.folder),
        library.files,
        note.source ? { source: note.source.key } : undefined,
      );

      const prevPath = this.notePaths.get(note.id);
      if (prevPath && prevPath !== nextPath) {
        try {
          if (await this.disk.exists(prevPath)) await this.disk.move(prevPath, nextPath);
        } catch {
          // If move fails (e.g. file removed externally), fall through to write cleanly.
        }
        this.writtenHashes.delete(prevPath);
      }

      if (this.writtenHashes.get(nextPath) === content) {
        this.notePaths.set(note.id, nextPath);
        continue;
      }

      try {
        await this.disk.write(nextPath, encoder.encode(content));
        this.notePaths.set(note.id, nextPath);
        this.writtenHashes.set(nextPath, content);
      } catch {
        // Ignore transient write errors (e.g., read-only disk in tests).
      }
    }
    if (active.length > 0) await this.ensureWatch();
  }

  private async collectMarkdownFiles(folder: string, depth = 0): Promise<readonly string[]> {
    if (depth > 4) return [];
    let entries;
    try {
      entries = await this.disk.list(folder);
    } catch {
      return [];
    }
    const found: string[] = [];
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      if (entry.kind === 'file' && isMarkdownPath(entry.name)) {
        found.push(entry.path);
      } else if (entry.kind === 'folder') {
        found.push(...(await this.collectMarkdownFiles(entry.path, depth + 1)));
      }
    }
    return found;
  }

  /** Imports new or externally edited `.md` files from `/Notes` back into `NotesStore`. */
  async syncFromDisk(): Promise<void> {
    if (this.disposed) return;
    const files = await this.collectMarkdownFiles(this.root);
    if (files.length === 0) return;

    this.syncingFromDisk = true;
    try {
      const items: {
        readonly path: string;
        readonly raw: string;
        readonly parsed: ParsedNoteFile;
        readonly inferredFolder: string | undefined;
      }[] = [];
      for (const path of files) {
        let raw: string;
        try {
          raw = decoder.decode(await this.disk.read(path));
        } catch {
          continue;
        }
        if (this.writtenHashes.get(path) === raw) continue;
        const fileName = path.slice(path.lastIndexOf('/') + 1);
        const parsed = parseMarkdownNoteFile(raw, stemOf(fileName));
        const relativeSubfolder = path.startsWith(`${this.root}/`)
          ? path.slice(this.root.length + 1).split('/')
          : [];
        const inferredFolder =
          parsed.folder ?? (relativeSubfolder.length > 1 ? relativeSubfolder[0] : undefined);
        items.push({ path, raw, parsed, inferredFolder });
      }
      if (items.length === 0) return;

      const now = this.now();
      // Apply all disk changes in ONE store transaction instead of triggering N SQLite flushes & re-renders.
      this.store.set((initial) => {
        let library = initial;
        for (const { path, raw, parsed, inferredFolder } of items) {
          const existing = parsed.id
            ? library.notes.find((n) => n.id === parsed.id)
            : parsed.source
              ? library.notes.find((n) => n.source?.key === parsed.source)
              : library.notes.find((n) => this.notePaths.get(n.id) === path);
          if (existing) {
            if (existing.sealed) continue;
            this.notePaths.set(existing.id, path);
            this.writtenHashes.set(path, raw);
            const mirror = serializeNoteMarkdownFile(
              existing,
              folderNameOf(library, existing.folder),
              library.files,
              existing.source ? { source: existing.source.key } : undefined,
            );
            if (mirror === raw) {
              const blocks = withFiles(existing.blocks, undefined, library);
              if (blocks !== existing.blocks) {
                library = change.write(library, existing.id, blocks, existing.edited);
              }
              continue;
            }
            const blocks = withFiles(parsed.blocks, existing, library);
            const sameText =
              blocks.map(blockText).join('\n').trim() ===
              existing.blocks.map(blockText).join('\n').trim();
            library = change.write(library, existing.id, blocks, sameText ? existing.edited : now);
            continue;
          }
          const [withFolder, folderId] = ensureFolder(library, inferredFolder);
          const [withNote, createdId] = change.addNote(withFolder, folderId, now, parsed.blocks);
          const finalNoteId = parsed.id ?? createdId;
          const updatedNotes = withNote.notes.map((n) =>
            n.id === createdId
              ? {
                  ...n,
                  id: finalNoteId,
                  pinned: parsed.pinned ?? false,
                  ...(parsed.source ? { source: { key: parsed.source, edited: now } } : {}),
                }
              : n,
          );
          this.notePaths.set(finalNoteId, path);
          this.writtenHashes.set(path, raw);
          library = { ...withNote, notes: updatedNotes };
        }
        return library;
      });
    } finally {
      this.syncingFromDisk = false;
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    this.unsubStore?.();
    this.unsubWatch?.();
    this.unsubStore = null;
    this.unsubWatch = null;
  }
}
