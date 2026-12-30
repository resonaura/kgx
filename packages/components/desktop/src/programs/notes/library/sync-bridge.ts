/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../../core/value.js';
import type { EditorDisk } from '../../editor/host.js';
import {
  AppleError,
  appleNotes,
  ObsidianVaultClient,
  ResoMdClient,
  type AppleAccount,
  type AppleProblem,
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
  readonly icloud: ProviderSyncStatus & { readonly problem?: AppleProblem };
  readonly obsidian: ProviderSyncStatus & { readonly vaultPath: string };
  readonly resomd: ProviderSyncStatus & { readonly serverUrl: string };
}

const NO_ICLOUD: NotesSyncState['icloud'] = { connected: false, label: '', count: 0 };
const ICLOUD = 'icloud:';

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
    icloud: NO_ICLOUD,
    obsidian: { connected: false, label: '', count: 0, vaultPath: '' },
    resomd: { connected: false, label: '', count: 0, serverUrl: '' },
  });

  private obsidianClient: ObsidianVaultClient | null = null;
  private resomdClient: ResoMdClient | null = null;
  private reading: Promise<void> | undefined;

  constructor(
    private readonly store: NotesStore,
    private readonly disk?: EditorDisk,
    private readonly folderSync?: NotesFolderSync | null,
    private readonly now: () => number = Date.now,
    private readonly fetchFn?: typeof fetch,
    /** The Apple Account of the system. Nobody signs in to one here. */
    readonly apple?: AppleAccount,
  ) {}

  private set(patch: Partial<NotesSyncState>): void {
    this.state.set((prev) => ({ ...prev, ...patch }));
  }

  /** Puts a note of another place among those here. One that was changed only here stays. */
  private upsertExternalNote(input: {
    readonly key: string;
    readonly title: string;
    readonly folderName: string;
    readonly markdown: string;
    readonly pinned?: boolean;
    readonly created?: number;
    readonly edited?: number;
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
    const now = this.now();
    const edited = input.edited ?? now;
    const source = { key: input.key, edited };

    this.store.set((library) => {
      const known = library.notes.find((note) => note.source?.key === input.key);
      if (known) {
        if (known.sealed || known.deleted !== undefined) return library;
        // Both sides have changed it: the one that was changed last is kept.
        if (input.edited !== undefined && known.edited > input.edited) return library;
        return change.changeNote(library, known.id, (note) => ({
          ...note,
          blocks,
          edited,
          source,
        }));
      }
      const [withFolder, folderId] = ensureFolderByName(library, input.folderName);
      const [withNote, createdId] = change.addNote(withFolder, folderId, edited, blocks);
      return change.changeNote(withNote, createdId, (note) => ({
        ...note,
        created: input.created ?? edited,
        pinned: input.pinned ?? false,
        source,
      }));
    });
  }

  // ── iCloud Notes ───────────────────────────────────────────────────────────

  /** Follows the Apple Account. Notes that have come stay when the account is left. */
  follow(): () => void {
    return (
      this.apple?.follow((address) => {
        if (address) void this.syncICloud();
        else this.set({ icloud: NO_ICLOUD });
      }) ?? (() => undefined)
    );
  }

  syncICloud(): Promise<void> {
    this.reading ??= this.readICloud().finally(() => {
      this.reading = undefined;
    });
    return this.reading;
  }

  private async readICloud(): Promise<void> {
    const { apple } = this;
    if (!apple) return;
    const { address, name } = apple.state.state();
    const label = name || address;
    this.set({ syncing: true, icloud: { ...this.state.state().icloud, connected: true, label } });
    try {
      const known = new Map(
        this.store
          .state()
          .notes.flatMap(({ source }) =>
            source?.key.startsWith(ICLOUD)
              ? [[source.key.slice(ICLOUD.length), source.edited] as const]
              : [],
          ),
      );
      const { all, changed } = await appleNotes(apple, known);
      for (const { id, folder, ...note } of changed)
        this.upsertExternalNote({ ...note, key: `${ICLOUD}${id}`, folderName: folder });
      await this.folderSync?.syncToDisk();
      this.set({
        icloud: { connected: true, label, count: all.size, lastSyncAt: this.now() },
      });
    } catch (error) {
      const problem = error instanceof AppleError ? error.problem : 'server';
      this.set({ icloud: { ...this.state.state().icloud, problem } });
    } finally {
      this.set({ syncing: false });
    }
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
          error: 'The vault folder could not be read.',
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
