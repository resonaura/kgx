/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DownloadedAppleAttachment } from '../../sync/index.js';
import { readMarkdown, writeMarkdown } from '../text/markdown.js';
import { blockText } from '../text/runs.js';
import { newId, textBlock, type Block } from '../text/types.js';
import * as change from './change.js';
import { FIRST_FOLDER, type Library, type Note } from './types.js';
import { titleOf } from './view.js';

export const ICLOUD_PREFIX = 'icloud:';
export const ATT_PREFIX = 'icloud-att:';
const ATT_MARKER = /^\{\{icloud-att:([^}]+)\}\}$/;

export interface ExternalNoteInput {
  readonly key: string;
  readonly title: string;
  readonly folderName: string;
  readonly folderId?: string;
  readonly changeTag?: string;
  readonly markdown: string;
  readonly pinned?: boolean;
  readonly created?: number;
  readonly edited?: number;
  readonly attachmentIds?: readonly string[];
}

export function unrefTimer(timer: unknown): void {
  if (typeof timer === 'object' && timer !== null && 'unref' in timer && typeof timer.unref === 'function') {
    timer.unref();
  }
}

export function ensureFolderByName(library: Library, name: string): readonly [Library, string] {
  const clean = name.trim();
  if (!clean) return [library, FIRST_FOLDER];
  const existing = library.folders.find(
    (f) => !f.rule && f.name.toLowerCase() === clean.toLowerCase(),
  );
  if (existing) return [library, existing.id];
  return change.addFolder(library, clean);
}

/** Converts parsed markdown + attachment IDs into blocks, replacing `{{icloud-att:ID}}` markers. */
export function blocksWithAttachments(
  markdown: string,
  title: string,
  attIds: readonly string[],
  knownFiles: Readonly<Record<string, unknown>>,
): readonly Block[] {
  const parsed = readMarkdown(markdown);
  const placed = new Set<string>();
  const out: Block[] = [];
  for (const block of parsed) {
    const match = block.type === 'text' ? ATT_MARKER.exec(blockText(block).trim()) : null;
    if (match?.[1]) {
      const fileId = `${ATT_PREFIX}${match[1]}`;
      if (knownFiles[fileId]) {
        placed.add(match[1]);
        out.push({ id: block.id, type: 'file', file: fileId, small: false });
      }
      continue;
    }
    out.push(block);
  }
  const first = out[0];
  const cleanTitle = title.trim();
  const hasTitle = first?.type === 'text' && first.kind === 'title';
  let blocks: Block[];
  if (out.length === 0) {
    blocks = [textBlock('title', title)];
  } else if (hasTitle) {
    blocks = out;
  } else if (
    first?.type === 'text' &&
    first.kind === 'body' &&
    cleanTitle !== '' &&
    blockText(first).trim().toLowerCase() === cleanTitle.toLowerCase()
  ) {
    blocks = [{ ...first, kind: 'title' }, ...out.slice(1)];
  } else {
    blocks = [textBlock('title', title), ...out];
  }
  // Remove a duplicated plain line immediately below the title when Apple stored title twice.
  if (
    blocks.length >= 2 &&
    blocks[0]?.type === 'text' &&
    blocks[0].kind === 'title' &&
    blocks[1]?.type === 'text' &&
    blocks[1].kind === 'body' &&
    blockText(blocks[0]).trim() !== '' &&
    blockText(blocks[1]).trim() === blockText(blocks[0]).trim()
  ) {
    blocks = [blocks[0], ...blocks.slice(2)];
  }
  for (const attId of attIds) {
    const fileId = `${ATT_PREFIX}${attId}`;
    if (!placed.has(attId) && knownFiles[fileId]) {
      placed.add(attId);
      blocks.push({ id: newId(), type: 'file', file: fileId, small: false });
    }
  }
  return blocks;
}

/** Serializes note blocks back to Markdown while preserving Apple attachment markers. */
export function markdownForApple(note: Note, library: Library): string {
  const lines: string[] = [];
  for (const block of note.blocks) {
    if (block.type === 'file' && block.file.startsWith(ATT_PREFIX)) {
      lines.push(`{{icloud-att:${block.file.slice(ATT_PREFIX.length)}}}`);
    } else {
      lines.push(writeMarkdown([block], (id) => library.files[id]?.name ?? 'File').trimEnd());
    }
  }
  return lines.join('\n');
}

/** Applies a batch of external notes + downloaded attachments cleanly without duplicating notes. */
export function applyExternalBatch(
  initial: Library,
  items: readonly ExternalNoteInput[],
  files: readonly DownloadedAppleAttachment[],
  now: number,
): { readonly library: Library; readonly touchedIds: readonly string[] } {
  let library = initial;
  const touchedIds: string[] = [];
  for (const file of files) {
    library = change.addFile(library, { ...file, id: `${ATT_PREFIX}${file.id}` });
  }
  for (const input of items) {
    const edited = input.edited ?? now;
    const source = {
      key: input.key,
      edited,
      ...(input.changeTag ? { tag: input.changeTag } : {}),
      ...(input.folderId ? { folderId: input.folderId } : {}),
    };
    const blocks = blocksWithAttachments(
      input.markdown,
      input.title,
      input.attachmentIds ?? [],
      library.files,
    );
    let known = library.notes.find((note) => note.source?.key === input.key);
    const wantTitle = input.title.trim().toLowerCase();
    const unlinkedMatches =
      input.created !== undefined
        ? library.notes.filter(
            (note) =>
              note.id !== known?.id &&
              !note.source &&
              !note.sealed &&
              note.deleted === undefined &&
              Math.abs(note.created - input.created!) <= 5_000 &&
              titleOf(note).trim().toLowerCase() === wantTitle,
          )
        : [];
    if (!known && unlinkedMatches.length > 0) {
      known = unlinkedMatches[0];
    }
    // Drop any extra redundant unlinked duplicates for this iCloud note.
    const extraDupIds = new Set(
      unlinkedMatches.filter((n) => n.id !== known?.id).map((n) => n.id),
    );
    if (extraDupIds.size > 0) {
      library = { ...library, notes: library.notes.filter((n) => !extraDupIds.has(n.id)) };
    }
    if (known) {
      if (known.sealed || known.deleted !== undefined) continue;
      const hasNewFiles = (input.attachmentIds ?? []).some(
        (attId) =>
          !known.blocks.some((b) => b.type === 'file' && b.file === `${ATT_PREFIX}${attId}`),
      );
      const hasUnsyncedLocalEdit = Boolean(
        known.source && known.edited > known.source.edited && input.edited !== undefined && known.edited > input.edited,
      );
      if (hasUnsyncedLocalEdit && !hasNewFiles) {
        continue;
      }
      library = change.changeNote(library, known.id, (note) => ({
        ...note,
        blocks,
        created: input.created && input.created > 0 ? input.created : note.created,
        edited: hasUnsyncedLocalEdit ? note.edited : edited,
        pinned: input.pinned ?? note.pinned,
        source,
      }));
      touchedIds.push(known.id);
      continue;
    }
    const [withFolder, folderId] = ensureFolderByName(library, input.folderName);
    const [withNote, createdId] = change.addNote(withFolder, folderId, edited, blocks);
    library = change.changeNote(withNote, createdId, (note) => ({
      ...note,
      created: input.created ?? edited,
      pinned: input.pinned ?? false,
      source,
    }));
    touchedIds.push(createdId);
  }
  return { library, touchedIds };
}
