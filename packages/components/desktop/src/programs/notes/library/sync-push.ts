/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createAppleNote,
  defaultAppleNotesFolderId,
  deleteAppleNote,
  saveAppleNote,
  type AppleAccount,
} from '../../sync/index.js';
import * as change from './change.js';
import type { NotesCursor } from './cursor.js';
import type { NotesStore } from './store.js';
import { ICLOUD_PREFIX, markdownForApple, unrefTimer } from './sync-helpers.js';
import type { Library, Note } from './types.js';

const PUSH_DEBOUNCE_MS = 1_500;

/**
 * Watches local edits & newly created notes and pushes them two-way to Apple CloudKit
 * (`com.apple.notes`) in place without creating duplicates.
 */
export class NotesICloudPusher {
  private readonly pushTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly pendingJobs = new Map<string, () => Promise<void>>();
  private readonly syncedContent = new Map<string, string>();
  private readonly syncedPinned = new Map<string, boolean>();
  private readonly creating = new Set<string>();
  private readonly initialLocalIds = new Set<string>();

  constructor(
    private readonly store: NotesStore,
    private readonly cursor: NotesCursor,
    private readonly apple: AppleAccount | undefined,
    private readonly isApplyingRemote: () => boolean,
    private readonly runAsRemote: (fn: () => void) => void,
    private readonly onError: (message: string) => void,
  ) {
    // Remember pre-existing local-only notes so we don't unexpectedly upload old local drafts
    // unless the user edits them; any newly created or edited note syncs immediately to iCloud.
    for (const note of store.state().notes) {
      if (!note.source) this.initialLocalIds.add(note.id);
    }
  }

  private sigOf(note: Note, library: Library): string {
    return `${note.pinned ? 1 : 0}:${note.deleted !== undefined ? 1 : 0}:${markdownForApple(note, library)}`;
  }

  snapshotSyncedContent(): void {
    const library = this.store.state();
    for (const note of library.notes) {
      if (!note.source?.key.startsWith(ICLOUD_PREFIX) || note.sealed) continue;
      const remoteId = note.source.key.slice(ICLOUD_PREFIX.length);
      this.syncedContent.set(remoteId, this.sigOf(note, library));
      this.syncedPinned.set(remoteId, note.pinned);
    }
  }

  /** Subscribes to `NotesStore` and schedules debounced two-way pushes to Apple CloudKit. */
  watch(): () => void {
    this.snapshotSyncedContent();
    return this.store.subscribe(() => {
      if (this.isApplyingRemote() || !this.apple?.has('ckdatabasews')) return;
      const library = this.store.state();
      for (const note of library.notes) {
        if (note.sealed) continue;
        if (note.source?.key.startsWith(ICLOUD_PREFIX)) {
          const remoteId = note.source.key.slice(ICLOUD_PREFIX.length);
          const sig = this.sigOf(note, library);
          const baseline = this.syncedContent.get(remoteId);
          if (baseline === undefined) {
            this.syncedContent.set(remoteId, sig);
            this.syncedPinned.set(remoteId, note.pinned);
            continue;
          }
          if (baseline === sig) continue;
          this.schedule(remoteId, () => this.pushExisting(note.id, remoteId, sig));
          continue;
        }
        // Newly created note while iCloud is connected -> push straight to iCloud!
        if (!note.source && note.deleted === undefined && !this.initialLocalIds.has(note.id)) {
          if (this.creating.has(note.id)) continue;
          const md = markdownForApple(note, library).trim();
          if (!md) continue;
          this.schedule(`create:${note.id}`, () => this.pushNew(note.id));
        }
      }
    });
  }

  private schedule(key: string, job: () => Promise<void>): void {
    const prev = this.pushTimers.get(key);
    if (prev) clearTimeout(prev);
    this.pendingJobs.set(key, job);
    const timer = setTimeout(() => {
      this.pushTimers.delete(key);
      this.pendingJobs.delete(key);
      void job();
    }, PUSH_DEBOUNCE_MS);
    unrefTimer(timer);
    this.pushTimers.set(key, timer);
  }

  private folderIdFor(note: Note, library: Library): string {
    const folder = library.folders.find((f) => f.id === note.folder);
    if (folder) {
      for (const [remoteFolderId, name] of Object.entries(this.cursor.folders)) {
        if (name.trim().toLowerCase() === folder.name.trim().toLowerCase()) {
          return remoteFolderId;
        }
      }
    }
    return defaultAppleNotesFolderId(this.cursor.folders);
  }

  private async pushNew(noteId: string): Promise<void> {
    const { apple } = this;
    if (!apple?.has('ckdatabasews') || this.creating.has(noteId)) return;
    const library = this.store.state();
    const note = library.notes.find((n) => n.id === noteId);
    if (!note || note.source || note.sealed || note.deleted !== undefined) return;
    const markdown = markdownForApple(note, library);
    if (!markdown.trim()) return;
    this.creating.add(noteId);
    try {
      const created = await createAppleNote(apple, {
        folderId: this.folderIdFor(note, library),
        markdown,
        created: note.created,
        edited: note.edited,
        pinned: note.pinned,
      });
      this.runAsRemote(() => {
        this.store.set((lib) =>
          change.changeNote(lib, noteId, (cur) => ({
            ...cur,
            source: {
              key: `${ICLOUD_PREFIX}${created.id}`,
              edited: created.edited,
              folderId: created.folderId,
              ...(created.changeTag ? { tag: created.changeTag } : {}),
            },
          })),
        );
      });
      const updatedLib = this.store.state();
      const updatedNote = updatedLib.notes.find((n) => n.id === noteId);
      if (updatedNote) {
        this.syncedContent.set(created.id, this.sigOf(updatedNote, updatedLib));
        this.syncedPinned.set(created.id, updatedNote.pinned);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.error(`Notes iCloud create failed: ${msg}`);
      this.onError(msg);
    } finally {
      this.creating.delete(noteId);
    }
  }

  private async pushExisting(noteId: string, remoteId: string, expectedSig: string): Promise<void> {
    const { apple } = this;
    if (!apple?.has('ckdatabasews')) return;
    const library = this.store.state();
    const note = library.notes.find((n) => n.id === noteId);
    if (!note || !note.source || note.sealed) return;
    const prevSig = this.syncedContent.get(remoteId);
    const prevPinned = this.syncedPinned.get(remoteId) ?? false;
    this.syncedContent.set(remoteId, expectedSig);
    try {
      if (note.deleted !== undefined) {
        await deleteAppleNote(apple, remoteId, note.source.tag, true);
        return;
      }
      const saved = await saveAppleNote(apple, {
        id: remoteId,
        markdown: markdownForApple(note, library),
        edited: note.edited,
        pinned: note.pinned,
        pinnedChanged: note.pinned !== prevPinned,
        ...(note.source.tag ? { changeTag: note.source.tag } : {}),
      });
      this.syncedPinned.set(remoteId, note.pinned);
      this.runAsRemote(() => {
        this.store.set((lib) =>
          change.changeNote(lib, noteId, (cur) =>
            cur.source
              ? {
                  ...cur,
                  source: {
                    ...cur.source,
                    edited: saved.edited,
                    ...(saved.changeTag ? { tag: saved.changeTag } : {}),
                  },
                }
              : cur,
          ),
        );
      });
    } catch (error) {
      if (prevSig !== undefined) this.syncedContent.set(remoteId, prevSig);
      const msg = error instanceof Error ? error.message : String(error);
      console.error(`Notes iCloud push failed: ${msg}`);
      this.onError(msg);
    }
  }

  /** Immediately flushes any debounced edits/creations (used on app shutdown). */
  async flushAll(): Promise<void> {
    for (const timer of this.pushTimers.values()) clearTimeout(timer);
    this.pushTimers.clear();
    const jobs = [...this.pendingJobs.values()];
    this.pendingJobs.clear();
    await Promise.all(jobs.map((job) => job().catch(() => undefined)));
  }

  dispose(): void {
    for (const timer of this.pushTimers.values()) clearTimeout(timer);
    this.pushTimers.clear();
    this.pendingJobs.clear();
  }
}
