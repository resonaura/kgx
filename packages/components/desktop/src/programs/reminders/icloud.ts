/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { unrefTimer } from '../notes/library/sync-helpers.js';
import type { AppleAccount } from '../sync/index.js';
import {
  appleReminders,
  createAppleReminder,
  deleteAppleReminder,
  saveAppleReminder,
} from '../sync/index.js';
import * as change from './library/change.js';
import type { RemindersStore } from './library/store.js';
import { NEW_LIST } from './library/types.js';

const POLL_MS = 30_000;

/** Bridges two-way iCloud CloudKit Reminders sync (pull + create + edit + delete) into `RemindersStore`. */
export class RemindersICloudBridge {
  private syncToken: string | undefined;
  private tags = new Map<string, string>();
  private applying = false;
  private creating = new Map<string, Promise<string | null>>();
  private dirtyWhileCreating = new Set<string>();
  private pollTimer: ReturnType<typeof setInterval> | undefined;
  private unfollow: (() => void) | undefined;

  constructor(
    private readonly store: RemindersStore,
    private readonly apple: AppleAccount,
    private readonly onRenameId?: (oldId: string, nextId: string) => void,
  ) {}

  isConnected(): boolean {
    return Boolean(this.apple.has('ckdatabasews') && this.apple.state.state().step === 'in');
  }

  /** Primary iCloud list id (preferring "Reminders") so new reminders default to iCloud when signed in. */
  defaultListId(): string | null {
    if (!this.isConnected()) return null;
    const icloudLists = this.store.state().lists.filter((l) => l.id.startsWith('icloud:'));
    const preferred =
      icloudLists.find((l) => l.name.trim().toLowerCase() === 'reminders') ?? icloudLists[0];
    return preferred?.id ?? null;
  }

  start(): () => void {
    this.unfollow = this.apple.follow((address) => {
      this.stopPoll();
      if (!address) return;
      void this.pull();
      this.pollTimer = setInterval(() => void this.pull(), POLL_MS);
      unrefTimer(this.pollTimer);
    });
    return () => this.stop();
  }

  private stopPoll(): void {
    if (this.pollTimer !== undefined) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
  }

  stop(): void {
    this.stopPoll();
    this.unfollow?.();
    this.unfollow = undefined;
  }

  async pull(): Promise<void> {
    if (!this.apple.has('ckdatabasews')) return;
    try {
      const res = await appleReminders(this.apple, this.syncToken);
      if (res.nextSyncToken) this.syncToken = res.nextSyncToken;
      if (res.lists.length === 0 && res.reminders.length === 0 && res.deleted.length === 0) return;
      this.applying = true;
      try {
        this.store.set((lib) => {
          const lists = [...lib.lists];
          const listIds = new Set(lists.map((l) => l.id));
          for (const l of res.lists) {
            const id = `icloud:${l.id}`;
            if (!listIds.has(id)) {
              listIds.add(id);
              lists.push({ ...NEW_LIST, id, name: l.name, color: l.color });
            }
          }
          const deletedIds = new Set(res.deleted.map((d) => `icloud:${d}`));
          const byId = new Map(
            lib.reminders.filter((r) => !deletedIds.has(r.id)).map((r) => [r.id, r]),
          );
          const fallbackList = lists.find((l) => l.id.startsWith('icloud:'))?.id ?? lists[0]?.id ?? 'reminders';
          for (const r of res.reminders) {
            const id = `icloud:${r.id}`;
            if (r.changeTag) this.tags.set(r.id, r.changeTag);
            const targetList = listIds.has(`icloud:${r.listId}`)
              ? `icloud:${r.listId}`
              : fallbackList;
            const prev = byId.get(id);
            byId.set(id, {
              id,
              list: targetList,
              section: prev?.section ?? null,
              parent: prev?.parent ?? null,
              order: prev?.order ?? byId.size,
              title: r.title,
              notes: r.notes,
              url: prev?.url ?? '',
              due: r.due,
              early: prev?.early ?? null,
              spot: prev?.spot ?? null,
              flagged: r.flagged,
              priority: r.priority,
              tags: prev?.tags ?? [],
              image: prev?.image ?? null,
              done: r.done,
              created: r.created,
              edited: r.edited,
            });
          }
          const preferredList =
            !lib.preferences.list.startsWith('icloud:')
              ? (lists.find((l) => l.id.startsWith('icloud:'))?.id ?? lib.preferences.list)
              : lib.preferences.list;
          return {
            ...lib,
            lists,
            reminders: [...byId.values()],
            preferences: { ...lib.preferences, list: preferredList },
          };
        });
      } finally {
        this.applying = false;
      }
    } catch (error) {
      console.error(`Reminders iCloud pull failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Creates a newly added local reminder on Apple CloudKit and links its ID cleanly in place. */
  create(localId: string): void {
    if (this.applying || !this.isConnected() || localId.startsWith('icloud:')) return;
    if (this.creating.has(localId)) return;
    const item = change.reminderOf(this.store.state(), localId);
    if (!item) return;
    const targetListId = item.list.startsWith('icloud:') ? item.list : this.defaultListId();
    if (!targetListId) return;
    const remoteListId = targetListId.slice('icloud:'.length);
    const job = createAppleReminder(this.apple, {
      listId: remoteListId,
      title: item.title,
      notes: item.notes,
      flagged: item.flagged,
      priority: item.priority,
      done: item.done,
      due: item.due,
      created: item.created,
    })
      .then((created) => {
        const nextId = `icloud:${created.id}`;
        if (created.changeTag) this.tags.set(created.id, created.changeTag);
        this.applying = true;
        try {
          this.store.set((lib) => ({
            ...lib,
            reminders: lib.reminders.map((r) =>
              r.id === localId
                ? { ...r, id: nextId, list: targetListId }
                : r.parent === localId
                  ? { ...r, parent: nextId }
                  : r,
            ),
          }));
        } finally {
          this.applying = false;
        }
        this.onRenameId?.(localId, nextId);
        if (this.dirtyWhileCreating.delete(localId)) this.push(nextId);
        return nextId;
      })
      .catch((error) => {
        console.error(`Reminders iCloud create failed: ${error instanceof Error ? error.message : String(error)}`);
        return null;
      })
      .finally(() => {
        this.creating.delete(localId);
      });
    this.creating.set(localId, job);
  }

  push(id: string): void {
    if (this.applying || !this.apple.has('ckdatabasews')) return;
    if (this.creating.has(id)) {
      this.dirtyWhileCreating.add(id);
      return;
    }
    if (!id.startsWith('icloud:')) return;
    const item = change.reminderOf(this.store.state(), id);
    if (!item) return;
    const remoteId = id.slice('icloud:'.length);
    const remoteListId = item.list.startsWith('icloud:') ? item.list.slice('icloud:'.length) : undefined;
    void saveAppleReminder(this.apple, {
      id: remoteId,
      title: item.title,
      notes: item.notes,
      flagged: item.flagged,
      priority: item.priority,
      done: item.done,
      due: item.due,
      ...(remoteListId ? { listId: remoteListId } : {}),
      ...(this.tags.get(remoteId) ? { changeTag: this.tags.get(remoteId) } : {}),
    })
      .then((saved) => {
        if (saved.changeTag) this.tags.set(remoteId, saved.changeTag);
      })
      .catch((error) => {
        console.error(`Reminders iCloud save failed: ${error instanceof Error ? error.message : String(error)}`);
      });
  }

  remove(id: string): void {
    if (this.applying || !this.apple.has('ckdatabasews') || !id.startsWith('icloud:')) return;
    const remoteId = id.slice('icloud:'.length);
    void deleteAppleReminder(this.apple, remoteId, this.tags.get(remoteId)).catch((error) => {
      console.error(`Reminders iCloud delete failed: ${error instanceof Error ? error.message : String(error)}`);
    });
  }
}
