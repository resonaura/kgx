/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../core/ports.js';
import { createValue } from '../core/value.js';
import type {
  ClipboardHistoryEntry,
  ClipboardHistoryState,
  ClipboardItemKind,
  ClipboardPort,
  ClipboardRecordInput,
} from './types.js';

const DEFAULT_MAX_ENTRIES = 50;
const MAX_PERSISTED_TEXT_CHARS = 32_768;
const MAX_PERSISTED_IMAGE_CHARS = 350_000;

function basenameOf(path: string): string {
  const parts = path.split('/').filter(Boolean);
  return parts.at(-1) ?? path;
}

/** Builds a concise single-line preview label for text, file lists, or PNG images. */
export function buildClipboardPreview(input: ClipboardRecordInput): string {
  if (input.kind === 'files' && input.files && input.files.length > 0) {
    const names = input.files.slice(0, 3).map(basenameOf).join(', ');
    if (input.files.length === 1) return names;
    const extra = input.files.length > 3 ? ` +${input.files.length - 3}` : '';
    return `${input.files.length} files: ${names}${extra}`;
  }
  if (input.kind === 'image') {
    return input.sourceApp ? `Image from ${input.sourceApp}` : 'Image (PNG)';
  }
  const singleLine = (input.text ?? '').replace(/\s+/g, ' ').trim();
  return singleLine.length > 140 ? `${singleLine.slice(0, 140)}…` : singleLine;
}

function fingerprintOf(
  input: Pick<ClipboardRecordInput, 'kind' | 'text' | 'files' | 'imageDataUrl'>,
): string {
  if (input.kind === 'files') return `files:${(input.files ?? []).join('\0')}`;
  if (input.kind === 'image') {
    const raw = input.imageDataUrl ?? '';
    return `image:${raw.length}:${raw.slice(0, 96)}:${raw.slice(-64)}`;
  }
  return `text:${input.text ?? ''}`;
}

function isValidKind(value: unknown): value is ClipboardItemKind {
  return value === 'text' || value === 'files' || value === 'image';
}

function readSaved(raw: string | null, maxEntries: number): readonly ClipboardHistoryEntry[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const entries: ClipboardHistoryEntry[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (
      typeof rec.id !== 'string' ||
      !isValidKind(rec.kind) ||
      typeof rec.createdAt !== 'number' ||
      !Number.isFinite(rec.createdAt) ||
      typeof rec.preview !== 'string'
    ) {
      continue;
    }
    const files = Array.isArray(rec.files)
      ? rec.files.filter((f): f is string => typeof f === 'string' && f.length > 0)
      : undefined;
    entries.push({
      id: rec.id,
      kind: rec.kind,
      createdAt: rec.createdAt,
      preview: rec.preview,
      ...(typeof rec.text === 'string' ? { text: rec.text } : {}),
      ...(files && files.length > 0 ? { files } : {}),
      ...(typeof rec.imageDataUrl === 'string' &&
      rec.imageDataUrl.length <= MAX_PERSISTED_IMAGE_CHARS
        ? { imageDataUrl: rec.imageDataUrl }
        : {}),
      ...(typeof rec.sourceApp === 'string' && rec.sourceApp.length > 0
        ? { sourceApp: rec.sourceApp }
        : {}),
      pinned: rec.pinned === true,
    });
  }
  return trimEntries(entries, maxEntries);
}

function trimEntries(
  entries: readonly ClipboardHistoryEntry[],
  maxEntries: number,
): readonly ClipboardHistoryEntry[] {
  const pinned = entries.filter((e) => e.pinned);
  const unpinned = entries.filter((e) => !e.pinned).slice(0, maxEntries);
  return [...pinned, ...unpinned];
}

function sanitizeForSave(entries: readonly ClipboardHistoryEntry[]): string {
  const compact = entries.map((entry) => ({
    ...entry,
    ...(entry.text && entry.text.length > MAX_PERSISTED_TEXT_CHARS
      ? { text: entry.text.slice(0, MAX_PERSISTED_TEXT_CHARS) }
      : {}),
    ...(entry.imageDataUrl && entry.imageDataUrl.length > MAX_PERSISTED_IMAGE_CHARS
      ? { imageDataUrl: undefined }
      : {}),
  }));
  return JSON.stringify(compact);
}

export interface CreateClipboardHistoryOptions {
  readonly store?: StorePort;
  readonly onWrite?: (entry: ClipboardHistoryEntry) => void;
  readonly maxEntries?: number;
}

/** Creates a persistent, deduplicated, pin-aware system Clipboard History port. */
export function createClipboardHistoryPort(
  options: CreateClipboardHistoryOptions = {},
): ClipboardPort {
  const maxEntries = Math.max(5, options.maxEntries ?? DEFAULT_MAX_ENTRIES);
  const value = createValue<ClipboardHistoryState>({
    entries: readSaved(options.store?.load() ?? null, maxEntries),
  });
  let seq = 0;

  const persist = (): void => {
    options.store?.save(sanitizeForSave(value.state().entries));
  };

  const record = (input: ClipboardRecordInput): void => {
    const hasContent =
      (input.kind === 'text' && Boolean(input.text && input.text.length > 0)) ||
      (input.kind === 'files' && Boolean(input.files && input.files.length > 0)) ||
      (input.kind === 'image' && Boolean(input.imageDataUrl && input.imageDataUrl.length > 0));
    if (!hasContent) return;

    const fp = fingerprintOf(input);
    const now = input.createdAt ?? Date.now();
    const preview = buildClipboardPreview(input);

    value.set((prev) => {
      const existing = prev.entries.find((e) => fingerprintOf(e) === fp);
      const rest = prev.entries.filter((e) => fingerprintOf(e) !== fp);
      seq += 1;
      const entry: ClipboardHistoryEntry = {
        id: existing?.id ?? `clip-${now}-${seq}`,
        kind: input.kind,
        createdAt: now,
        preview,
        ...(input.text !== undefined ? { text: input.text } : {}),
        ...(input.files && input.files.length > 0 ? { files: [...input.files] } : {}),
        ...(input.imageDataUrl !== undefined ? { imageDataUrl: input.imageDataUrl } : {}),
        ...(input.sourceApp
          ? { sourceApp: input.sourceApp }
          : existing?.sourceApp
            ? { sourceApp: existing.sourceApp }
            : {}),
        pinned: existing?.pinned ?? false,
      };
      return { entries: trimEntries([entry, ...rest], maxEntries) };
    });
    persist();
  };

  const paste = (id: string): void => {
    const found = value.state().entries.find((e) => e.id === id);
    if (!found) return;
    value.set((prev) => {
      const bumped: ClipboardHistoryEntry = { ...found, createdAt: Date.now() };
      const rest = prev.entries.filter((e) => e.id !== id);
      return { entries: trimEntries([bumped, ...rest], maxEntries) };
    });
    persist();
    options.onWrite?.(found);
  };

  const togglePin = (id: string): void => {
    value.set((prev) => {
      const next = prev.entries.map((e) => (e.id === id ? { ...e, pinned: !e.pinned } : e));
      return { entries: trimEntries(next, maxEntries) };
    });
    persist();
  };

  const remove = (id: string): void => {
    value.set((prev) => ({
      entries: prev.entries.filter((e) => e.id !== id),
    }));
    persist();
  };

  const clear = (keepPinned = true): void => {
    value.set((prev) => ({
      entries: keepPinned ? prev.entries.filter((e) => e.pinned) : [],
    }));
    persist();
  };

  return {
    state: value.state,
    subscribe: value.subscribe,
    record,
    paste,
    togglePin,
    remove,
    clear,
  };
}
