/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../../core/ports.js';
import { createValue } from '../../../core/value.js';
import type { EditorDisk } from '../../editor/host.js';
import {
  AppleError,
  appleNotes,
  downloadAppleAttachments,
  ObsidianVaultClient,
  ResoMdClient,
  type AppleAccount,
  type AppleNote,
  type AppleProblem,
  type DownloadedAppleAttachment,
  type ResoMdConfig,
} from '../../sync/index.js';
import { applyPins, NotesCursor } from './cursor.js';
import * as change from './change.js';
import type { NotesFolderSync } from './folder-sync.js';
import type { NotesStore } from './store.js';
import { NotesICloudPusher } from './sync-push.js';
import {
  applyExternalBatch,
  ATT_PREFIX,
  ICLOUD_PREFIX,
  unrefTimer,
  type ExternalNoteInput,
} from './sync-helpers.js';

export interface ProviderSyncStatus {
  readonly connected: boolean;
  readonly label: string;
  readonly count: number;
  readonly lastSyncAt?: number;
  readonly error?: string;
}

export interface NotesSyncState {
  readonly syncing: boolean;
  readonly icloud: ProviderSyncStatus & { readonly problem?: AppleProblem };
  readonly obsidian: ProviderSyncStatus & { readonly vaultPath: string };
  readonly resomd: ProviderSyncStatus & { readonly serverUrl: string };
}

const NO_ICLOUD: NotesSyncState['icloud'] = { connected: false, label: '', count: 0 };
const ACTIVE_POLL_MS = 8_000;
const BG_POLL_MS = 60_000;
const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Coordinates two-way realtime iCloud Notes (with embedded attachments), Obsidian Vault,
 * and ResoMD synchronization into `NotesStore` without creating duplicates.
 */
export class NotesSyncBridge {
  readonly state = createValue<NotesSyncState>({
    syncing: false,
    icloud: NO_ICLOUD,
    obsidian: { connected: false, label: '', count: 0, vaultPath: '' },
    resomd: { connected: false, label: '', count: 0, serverUrl: '' },
  });

  private obsidianClient: ObsidianVaultClient | null = null;
  private resomdClient: ResoMdClient | null = null;
  private reading: Promise<void> | undefined;
  private active = true;
  private pollTimer: ReturnType<typeof setInterval> | undefined;
  private applyingRemote = false;
  private readonly cursor: NotesCursor;
  private readonly pusher: NotesICloudPusher;
  private unsubLocal: (() => void) | undefined;

  constructor(
    private readonly store: NotesStore,
    private readonly disk?: EditorDisk,
    private readonly folderSync?: NotesFolderSync | null,
    private readonly now: () => number = Date.now,
    private readonly fetchFn?: typeof fetch,
    /** The Apple Account of the system. Nobody signs in to one here. */
    readonly apple?: AppleAccount,
    syncState?: StorePort,
    private readonly onRemoteChange?: (noteIds: readonly string[]) => void,
  ) {
    this.cursor = new NotesCursor(syncState);
    this.pusher = new NotesICloudPusher(
      store,
      this.cursor,
      apple,
      () => this.applyingRemote,
      (fn) => {
        this.applyingRemote = true;
        try {
          fn();
        } finally {
          this.applyingRemote = false;
        }
      },
      (error) => this.set({ icloud: { ...this.state.state().icloud, error } }),
    );
  }

  /** True when the system Apple Account is signed in with CloudKit Notes enabled. */
  isICloudConnected(): boolean {
    return Boolean(this.apple?.has('ckdatabasews') && this.apple.state.state().step === 'in');
  }

  /** Preferred folder id for newly created notes when iCloud Notes is connected. */
  defaultICloudFolderId(): string | null {
    if (!this.isICloudConnected()) return null;
    const folders = this.store.state().folders.filter((f) => !f.rule);
    const icloudFolder =
      folders.find((f) => f.name.trim().toLowerCase() === 'icloud') ??
      folders.find((f) => f.name.trim().toLowerCase() === 'notes');
    return icloudFolder?.id ?? null;
  }

  flushPendingPushes(): Promise<void> {
    return this.pusher.flushAll();
  }

  private set(patch: Partial<NotesSyncState>): void {
    this.state.set((prev) => ({ ...prev, ...patch }));
  }

  /** Switches realtime polling cadence (8s active, 60s background) and syncs immediately on focus. */
  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.restartPoll();
    if (active && this.apple?.has('ckdatabasews')) void this.syncICloud();
  }

  private restartPoll(): void {
    if (this.pollTimer !== undefined) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
    if (!this.apple || this.apple.state.state().step !== 'in') return;
    this.pollTimer = setInterval(() => {
      if (this.apple?.has('ckdatabasews') && !this.reading) void this.syncICloud();
    }, this.active ? ACTIVE_POLL_MS : BG_POLL_MS);
    unrefTimer(this.pollTimer);
  }

  private upsertExternalNotes(
    items: readonly ExternalNoteInput[],
    files: readonly DownloadedAppleAttachment[] = [],
  ): void {
    if (items.length === 0 && files.length === 0) return;
    let touchedIds: readonly string[] = [];
    this.applyingRemote = true;
    try {
      this.store.set((initial) => {
        const res = applyExternalBatch(initial, items, files, this.now());
        touchedIds = res.touchedIds;
        return res.library;
      });
    } finally {
      this.applyingRemote = false;
    }
    this.pusher.snapshotSyncedContent();
    if (touchedIds.length > 0) this.onRemoteChange?.(touchedIds);
  }

  private removeRemoteDeleted(remoteIds: readonly string[]): void {
    if (remoteIds.length === 0) return;
    const keys = new Set(remoteIds.map((id) => `${ICLOUD_PREFIX}${id}`));
    const now = this.now();
    this.applyingRemote = true;
    try {
      this.store.set((initial) => {
        let library = initial;
        for (const note of initial.notes) {
          if (note.source && keys.has(note.source.key) && note.deleted === undefined) {
            library = change.remove(library, note.id, now);
          }
        }
        return library;
      });
    } finally {
      this.applyingRemote = false;
    }
  }

  // ── iCloud Notes ───────────────────────────────────────────────────────────

  /** Follows the Apple Account with realtime incremental delta sync + two-way write-back. */
  follow(): () => void {
    this.unsubLocal = this.pusher.watch();
    const stopApple =
      this.apple?.follow((address) => {
        if (address) {
          this.cursor.load(address);
          void this.syncICloud();
          this.restartPoll();
        } else {
          if (this.pollTimer !== undefined) clearInterval(this.pollTimer);
          this.pollTimer = undefined;
          this.set({ icloud: NO_ICLOUD });
        }
      }) ?? (() => undefined);
    return () => {
      stopApple();
      this.unsubLocal?.();
      this.unsubLocal = undefined;
      if (this.pollTimer !== undefined) {
        clearInterval(this.pollTimer);
        this.pollTimer = undefined;
      }
      this.pusher.dispose();
    };
  }

  syncICloud(forceFull = false): Promise<void> {
    if (forceFull) this.cursor.token = undefined;
    this.reading ??= this.readICloud().finally(() => {
      this.reading = undefined;
    });
    return this.reading;
  }

  private async ingestAppleBatch(
    apple: AppleAccount,
    batch: readonly AppleNote[],
    label: string,
    total: number,
  ): Promise<void> {
    const existingFiles = new Set(
      Object.keys(this.store.state().files)
        .filter((k) => k.startsWith(ATT_PREFIX))
        .map((k) => k.slice(ATT_PREFIX.length)),
    );
    const downloaded = await downloadAppleAttachments(
      apple,
      batch.flatMap((n) => n.attachments),
      existingFiles,
    );
    this.upsertExternalNotes(
      batch.map(({ id, folder, folderId, changeTag, attachments, ...note }) => ({
        ...note,
        key: `${ICLOUD_PREFIX}${id}`,
        folderName: folder,
        ...(folderId ? { folderId } : {}),
        ...(changeTag ? { changeTag } : {}),
        attachmentIds: attachments.map((a) => a.id),
      })),
      downloaded,
    );
    await this.store.flush();
    this.set({ icloud: { connected: true, label, count: total } });
  }

  private async readICloud(): Promise<void> {
    const { apple } = this;
    if (!apple) return;
    const { address, name } = apple.state.state();
    this.cursor.load(address);
    const label = name || address;
    const prevCount = this.state.state().icloud.count;
    if(!this.store.state().notes.some(n=>n.source?.key.startsWith(ICLOUD_PREFIX))) this.cursor.token = undefined;
    const isDelta = this.cursor.token !== undefined;
    if (!isDelta) this.set({ syncing: true, icloud: { ...this.state.state().icloud, connected: true, label } });
    try {
      const known = new Map(
        this.store.state().notes.flatMap(({ source }) =>
          source?.key.startsWith(ICLOUD_PREFIX) ? [[source.key.slice(ICLOUD_PREFIX.length), source.edited] as const] : [],
        ),
      );
      let streamed = false;
      const pendingBatches: Promise<void>[] = [];
      const result = await appleNotes(apple, known, {
        ...(this.cursor.token ? { syncToken: this.cursor.token } : {}),
        knownFolders: this.cursor.folders,
        refreshPins: !this.cursor.pins,
        knownPins: new Map(this.store.state().notes.flatMap(({source,pinned}) =>
          source?.key.startsWith(ICLOUD_PREFIX) ? [[source.key.slice(ICLOUD_PREFIX.length),pinned] as const] : [])) ,
        onBatch: (batch, total) => {
          if(apple.state.state().address !== address) return;
          streamed = true;
          pendingBatches.push(this.ingestAppleBatch(apple, batch, label, isDelta ? Math.max(prevCount, total) : total));
        },
      });
      await Promise.all(pendingBatches);
      if(apple.state.state().address !== address) return;
      if (!streamed && result.changed.length > 0) {
        await this.ingestAppleBatch(apple, result.changed, label, Math.max(prevCount, result.all.size));
      }
      if (apple.state.state().address !== address) return;
      this.removeRemoteDeleted(result.deleted);
      const updated = applyPins(this.store.state(),result.pins);
      if(updated !== this.store.state()){
        this.applyingRemote=true;
        try{
          this.store.set(()=>updated);
          this.pusher.snapshotSyncedContent();
        } finally {
          this.applyingRemote=false;
        }
      }
      await this.store.flush();
      if(this.store.problem.state()) throw new Error('The changed notes were not saved.');
      if(apple.state.state().address !== address) return;
      this.cursor.advance(result.nextSyncToken,result.folders);
      if (result.changed.length > 0 || result.deleted.length > 0) await this.folderSync?.syncToDisk();
      const totalICloud = this.store.state().notes.filter((n) => n.source?.key.startsWith(ICLOUD_PREFIX) && n.deleted === undefined).length;
      this.set({ icloud: { connected: true, label, count: Math.max(totalICloud, result.full ? result.all.size : prevCount), lastSyncAt: this.now() } });
    } catch (error) {
      this.set({ icloud: { ...this.state.state().icloud, problem: error instanceof AppleError ? error.problem : 'server' } });
    } finally {
      this.set({ syncing: false });
    }
  }

  // ── Obsidian Vault ─────────────────────────────────────────────────────────

  async connectObsidian(vaultPath: string): Promise<void> {
    const fail = (error: string): void =>
      this.set({ syncing: false, obsidian: { connected: false, label: vaultPath, count: 0, vaultPath, error } });
    if (!this.disk) return fail('No filesystem bridge available in this host.');
    this.set({ syncing: true, obsidian: { ...this.state.state().obsidian, vaultPath, error: undefined } });
    const client = new ObsidianVaultClient(this.disk, vaultPath);
    if (!(await client.verifyVault()).ok) return fail('The vault folder could not be read.');
    this.obsidianClient = client;
    await this.syncObsidian();
  }

  async syncObsidian(): Promise<void> {
    const client = this.obsidianClient;
    if (!client) return;
    this.set({ syncing: true, obsidian: { ...this.state.state().obsidian, error: undefined } });
    try {
      const notes = await client.listNotes();
      this.upsertExternalNotes(
        notes.map((item) => ({
          key: `obsidian:${item.relativePath}`,
          title: item.title,
          folderName: item.folder,
          markdown: item.body,
        })),
      );
      await this.folderSync?.syncToDisk();
      const name = client.vaultPath.slice(client.vaultPath.lastIndexOf('/') + 1) || 'Obsidian';
      this.set({
        syncing: false,
        obsidian: {
          connected: true,
          label: name,
          count: notes.length,
          vaultPath: client.vaultPath,
          lastSyncAt: this.now(),
        },
      });
    } catch (error) {
      this.set({
        syncing: false,
        obsidian: { ...this.state.state().obsidian, error: reasonOf(error) },
      });
    }
  }

  disconnectObsidian(): void {
    this.obsidianClient = null;
    this.set({ obsidian: { connected: false, label: '', count: 0, vaultPath: '' } });
  }

  // ── ResoMD Cloud ───────────────────────────────────────────────────────────

  async connectResoMd(config: Omit<ResoMdConfig, 'fetchFn'>): Promise<void> {
    this.set({
      syncing: true,
      resomd: { ...this.state.state().resomd, serverUrl: config.serverUrl, error: undefined },
    });
    this.resomdClient = new ResoMdClient({
      ...config,
      ...(this.fetchFn ? { fetchFn: this.fetchFn } : {}),
    });
    await this.syncResoMd();
  }

  async syncResoMd(): Promise<void> {
    const client = this.resomdClient;
    if (!client) return;
    this.set({ syncing: true, resomd: { ...this.state.state().resomd, error: undefined } });
    try {
      const docs = await client.pullAllDocuments();
      this.upsertExternalNotes(
        docs.map((doc) => ({
          key: `resomd:${doc.id}`,
          title: doc.title,
          folderName: doc.folderName,
          markdown: doc.content,
        })),
      );
      await this.folderSync?.syncToDisk();
      this.set({
        syncing: false,
        resomd: {
          connected: true,
          label: client.apiBase.replace(/\/v1$/, ''),
          count: docs.length,
          serverUrl: client.apiBase.replace(/\/v1$/, ''),
          lastSyncAt: this.now(),
        },
      });
    } catch (error) {
      this.set({
        syncing: false,
        resomd: { ...this.state.state().resomd, connected: false, error: reasonOf(error) },
      });
    }
  }

  disconnectResoMd(): void {
    this.resomdClient = null;
    this.set({ resomd: { connected: false, label: '', count: 0, serverUrl: '' } });
  }
}
