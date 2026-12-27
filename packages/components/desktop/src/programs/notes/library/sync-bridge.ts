/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../../core/value.js';
import type { EditorDisk } from '../../editor/host.js';
import {
  ICloudNotesClient,
  ObsidianVaultClient,
  ResoMdClient,
  signInAppleICloud,
  verifyApple2FA,
  type AppleICloudSession,
  type ApplePending2FA,
  type ResoMdConfig,
} from '../../sync/index.js';
import { readMarkdown } from '../text/markdown.js';
import { textBlock } from '../text/types.js';
import * as change from './change.js';
import type { NotesFolderSync } from './folder-sync.js';
import type { NotesStore } from './store.js';
import { FIRST_FOLDER, type Library } from './types.js';

export interface ProviderSyncStatus {
  readonly connected: boolean;
  readonly label: string;
  readonly count: number;
  readonly lastSyncAt?: number;
  readonly error?: string;
}

export interface NotesSyncState {
  readonly syncing: boolean;
  readonly icloud: ProviderSyncStatus & { readonly pending2FA: ApplePending2FA | null };
  readonly obsidian: ProviderSyncStatus & { readonly vaultPath: string };
  readonly resomd: ProviderSyncStatus & { readonly serverUrl: string };
}

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

function ensureFolderByName(library: Library, name: string): readonly [Library, string] {
  const clean = name.trim();
  if (!clean) return [library, FIRST_FOLDER];
  const existing = library.folders.find(
    (f) => !f.rule && f.name.toLowerCase() === clean.toLowerCase(),
  );
  if (existing) return [library, existing.id];
  return change.addFolder(library, clean);
}

/**
 * Coordinates iCloud Notes, Obsidian Vault, and ResoMD synchronization into `NotesStore` without
 * creating duplicates on repeat syncs (keyed by external provider note IDs).
 */
export class NotesSyncBridge {
  readonly state = createValue<NotesSyncState>({
    syncing: false,
    icloud: { connected: false, label: '', count: 0, pending2FA: null },
    obsidian: { connected: false, label: '', count: 0, vaultPath: '' },
    resomd: { connected: false, label: '', count: 0, serverUrl: '' },
  });

  private icloudClient: ICloudNotesClient | null = null;
  private obsidianClient: ObsidianVaultClient | null = null;
  private resomdClient: ResoMdClient | null = null;
  private readonly externalToLocalId = new Map<string, string>();

  constructor(
    private readonly store: NotesStore,
    private readonly disk?: EditorDisk,
    private readonly folderSync?: NotesFolderSync | null,
    private readonly now: () => number = Date.now,
    private readonly fetchFn?: typeof fetch,
  ) {}

  private set(patch: Partial<NotesSyncState>): void {
    this.state.set((prev) => ({ ...prev, ...patch }));
  }

  private upsertExternalNote(input: {
    readonly key: string;
    readonly title: string;
    readonly folderName: string;
    readonly markdown: string;
    readonly pinned?: boolean;
  }): void {
    const parsed = readMarkdown(input.markdown);
    const first = parsed[0];
    const hasTitle = first?.type === 'text' && first.kind === 'title';
    const blocks =
      parsed.length === 0
        ? [textBlock('title', input.title)]
        : hasTitle
          ? parsed
          : [textBlock('title', input.title), ...parsed];
    const timestamp = this.now();

    this.store.set((library) => {
      const existingId = this.externalToLocalId.get(input.key);
      if (existingId && library.notes.some((n) => n.id === existingId && !n.sealed)) {
        return change.write(library, existingId, blocks, timestamp);
      }
      const [withFolder, folderId] = ensureFolderByName(library, input.folderName);
      const [withNote, createdId] = change.addNote(withFolder, folderId, timestamp, blocks);
      this.externalToLocalId.set(input.key, createdId);
      if (!input.pinned) return withNote;
      return change.pin(withNote, createdId);
    });
  }

  // ── iCloud Notes ───────────────────────────────────────────────────────────

  async beginICloudSignIn(
    accountName: string,
    password: string,
    proxyUrl?: string,
  ): Promise<'authenticated' | '2fa-required' | 'error'> {
    this.set({
      syncing: true,
      icloud: { ...this.state.state().icloud, label: accountName, error: undefined },
    });
    try {
      const result = await signInAppleICloud(accountName, password, {
        ...(proxyUrl !== undefined ? { proxyUrl } : {}),
        ...(this.fetchFn ? { fetchFn: this.fetchFn } : {}),
      });
      if (result.status === '2fa-required') {
        this.set({
          syncing: false,
          icloud: { connected: false, label: accountName, count: 0, pending2FA: result },
        });
        return '2fa-required';
      }
      await this.connectICloudSession(result.session);
      return 'authenticated';
    } catch (error) {
      this.set({
        syncing: false,
        icloud: {
          connected: false,
          label: accountName,
          count: 0,
          pending2FA: null,
          error: reasonOf(error),
        },
      });
      return 'error';
    }
  }

  async completeICloud2FA(code: string): Promise<boolean> {
    const pending = this.state.state().icloud.pending2FA;
    if (!pending) return false;
    this.set({ syncing: true, icloud: { ...this.state.state().icloud, error: undefined } });
    try {
      const session = await verifyApple2FA(
        pending,
        code,
        this.fetchFn ? { fetchFn: this.fetchFn } : {},
      );
      await this.connectICloudSession(session);
      return true;
    } catch (error) {
      this.set({
        syncing: false,
        icloud: { ...this.state.state().icloud, error: reasonOf(error) },
      });
      return false;
    }
  }

  async connectICloudSession(session: AppleICloudSession): Promise<void> {
    this.icloudClient = new ICloudNotesClient(session, this.fetchFn);
    await this.syncICloud();
  }

  async syncICloud(): Promise<void> {
    const client = this.icloudClient;
    if (!client) return;
    this.set({ syncing: true, icloud: { ...this.state.state().icloud, error: undefined } });
    try {
      const { notes } = await client.fetchNotes();
      for (const item of notes) {
        this.upsertExternalNote({
          key: `icloud:${item.recordName}`,
          title: item.title,
          folderName: item.folderName,
          markdown: item.markdown,
          pinned: item.isPinned,
        });
      }
      await this.folderSync?.syncToDisk();
      this.set({
        syncing: false,
        icloud: {
          connected: true,
          label: client.session.fullName ?? client.session.accountName,
          count: notes.length,
          lastSyncAt: this.now(),
          pending2FA: null,
        },
      });
    } catch (error) {
      this.set({
        syncing: false,
        icloud: { ...this.state.state().icloud, error: reasonOf(error) },
      });
    }
  }

  disconnectICloud(): void {
    this.icloudClient = null;
    this.set({ icloud: { connected: false, label: '', count: 0, pending2FA: null } });
  }

  // ── Obsidian Vault ─────────────────────────────────────────────────────────

  async connectObsidian(vaultPath: string): Promise<void> {
    if (!this.disk) {
      this.set({
        obsidian: {
          connected: false,
          label: vaultPath,
          count: 0,
          vaultPath,
          error: 'No filesystem bridge available in this host.',
        },
      });
      return;
    }
    this.set({
      syncing: true,
      obsidian: { ...this.state.state().obsidian, vaultPath, error: undefined },
    });
    const client = new ObsidianVaultClient(this.disk, vaultPath);
    const check = await client.verifyVault();
    if (!check.ok) {
      this.set({
        syncing: false,
        obsidian: {
          connected: false,
          label: vaultPath,
          count: 0,
          vaultPath,
          error: `Vault folder "${vaultPath}" could not be read.`,
        },
      });
      return;
    }
    this.obsidianClient = client;
    await this.syncObsidian();
  }

  async syncObsidian(): Promise<void> {
    const client = this.obsidianClient;
    if (!client) return;
    this.set({ syncing: true, obsidian: { ...this.state.state().obsidian, error: undefined } });
    try {
      const notes = await client.listNotes();
      for (const item of notes) {
        this.upsertExternalNote({
          key: `obsidian:${item.relativePath}`,
          title: item.title,
          folderName: item.folder,
          markdown: item.body,
        });
      }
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
      for (const doc of docs) {
        this.upsertExternalNote({
          key: `resomd:${doc.id}`,
          title: doc.title,
          folderName: doc.folderName,
          markdown: doc.content,
        });
      }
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
