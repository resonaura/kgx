/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { preview } from './library/preview.js';
import {
  NO_ACCOUNTS,
  type AccountsState,
  type ICloudConnectionState,
} from './library/connection.js';
import type { Value } from '../../core/value.js';
import { bytesToDataUrl } from '../media/types.js';
import {
  AppleError,
  ImmichClient,
  type AppleAccount,
  type ImmichConfig,
  type PhotoRecord,
  type UnifiedPhoto,
} from '../sync/index.js';
import {
  applyRenewedPhotos,
  fetchPhoto,
  LifoLimiter,
  pushPhotoFlag,
  scanPhotos,
  warmICloudThumbnails,
} from './icloud.js';
import { fetchImmichPhotoRecords } from './immich.js';
import type { PhotoCacheConfig, PhotoCachePort } from './cache.js';

/** Small pictures that stay in memory. */
const THUMBNAILS = 800;

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export {
  NO_ACCOUNTS,
  type AccountsState,
  type ICloudConnectionState,
  type ImmichConnectionState,
} from './library/connection.js';

/** The photos that are kept elsewhere: on an Immich server, and in iCloud. */
export abstract class PhotoAccounts<State extends AccountsState> {
  abstract readonly state: Value<State>;
  protected immichRecords: readonly PhotoRecord[] = [];
  protected icloudRecords: readonly PhotoRecord[] = [];
  private immichClient: ImmichClient | null = null;
  private reading: Promise<void> | undefined;
  private hydrated: Promise<void> = Promise.resolve();
  private readonly remoteUrlCache = new Map<string, string>();
  private readonly hiddenRamKeys = new Set<string>();
  private readonly inflightThumbs = new Map<string, Promise<string | null>>();
  private readonly thumbLimiter = new LifoLimiter(6);
  private warmAbort: AbortController | null = null;
  private indexFlushTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly fetchFn: typeof fetch | undefined,
    /** The Apple Account of the system. Nobody signs in to one here. */
    readonly apple: AppleAccount | undefined,
    /** Optional persistent disk cache (with AES-256-GCM encryption for Hidden assets). */
    readonly cache?: PhotoCachePort,
  ) {}

  protected stopWarmup(): void {
    this.warmAbort?.abort();
    this.warmAbort = null;
    if (this.indexFlushTimer !== undefined) {
      clearTimeout(this.indexFlushTimer);
      this.indexFlushTimer = undefined;
    }
  }

  private applyCachedRecords(
    cachedICloud: readonly PhotoRecord[],
    cachedImmich: readonly PhotoRecord[],
  ): boolean {
    let changed = false;
    if (cachedICloud.length > this.icloudRecords.length) {
      this.icloudRecords = cachedICloud;
      this.setAccounts({
        icloud: {
          connected: true,
          accountName: this.apple?.state.state().address ?? '',
          assetCount: cachedICloud.length,
        },
      });
      changed = true;
    }
    if (cachedImmich.length > this.immichRecords.length) {
      this.immichRecords = cachedImmich;
      changed = true;
    }
    if (changed) this.recompute();
    return changed;
  }

  protected startHydration(): Promise<void> {
    if (this.cache) this.setAccounts({ hydrating: true });
    if (this.cache?.readIndexSync) {
      this.applyCachedRecords(
        this.cache.readIndexSync('icloud'),
        this.cache.readIndexSync('immich'),
      );
    }
    this.hydrated = this.hydrateCache().finally(() => this.setAccounts({ hydrating: false }));
    return this.hydrated;
  }

  protected async hydrateCache(): Promise<void> {
    if (!this.cache) return;
    try {
      const [cachedICloud, cachedImmich, stats] = await Promise.all([
        this.cache.readIndex('icloud'),
        this.cache.readIndex('immich'),
        this.cache.stats(),
      ]);
      this.setAccounts({ cacheStats: stats });
      this.applyCachedRecords(cachedICloud, cachedImmich);
    } catch {
      // Cache hydration is best-effort; network sync will populate cleanly.
    }
  }

  async refreshCacheStats(): Promise<void> {
    if (!this.cache) return;
    const stats = await this.cache.stats().catch(() => null);
    if (stats) this.setAccounts({ cacheStats: stats });
  }

  async configureCache(patch: Partial<PhotoCacheConfig>): Promise<void> {
    if (!this.cache) return;
    const stats = await this.cache.configure(patch);
    this.setAccounts({ cacheStats: stats });
  }

  async clearCache(scope: 'all' | 'originals' | 'hidden' = 'all'): Promise<void> {
    if (scope === 'all') {
      this.remoteUrlCache.clear();
      this.hiddenRamKeys.clear();
    } else if (scope === 'hidden') {
      this.clearHiddenMemory();
    }
    if (!this.cache) return;
    const stats = await this.cache.clear(scope);
    this.setAccounts({ cacheStats: stats });
  }

  protected clearHiddenMemory(): void {
    for (const key of this.hiddenRamKeys) this.remoteUrlCache.delete(key);
    this.hiddenRamKeys.clear();
  }

  /** Follows the Apple Account: its photos come with it and leave with it. */
  protected followApple(): () => void {
    return (
      this.apple?.follow((address) => {
        if (address) void this.syncICloud();
        else if (this.apple?.state.state().step === 'out') this.dropICloud();
      }) ?? (() => undefined)
    );
  }

  /** The photos of one of them changed. */
  protected abstract recompute(): void;
  protected abstract setAccounts(patch: Partial<AccountsState>): void;

  /** Connects to an Immich server, validates connectivity, and pulls assets + albums. */
  async connectImmich(config: Omit<ImmichConfig, 'fetchFn'>): Promise<void> {
    this.setAccounts({
      syncing: true,
      immich: { ...this.state.state().immich, error: undefined, serverUrl: config.serverUrl },
    });
    try {
      const client = new ImmichClient({
        ...config,
        ...(this.fetchFn ? { fetchFn: this.fetchFn } : {}),
      });
      const ping = await client.ping();
      if (!ping.ok) throw new Error('Immich server did not respond with pong');
      this.immichClient = client;
      await this.syncImmich(ping.version);
    } catch (error) {
      this.setAccounts({
        syncing: false,
        immich: {
          connected: false,
          serverUrl: config.serverUrl,
          assetCount: 0,
          error: reasonOf(error),
        },
      });
    }
  }

  async syncImmich(knownVersion?: string): Promise<void> {
    const client = this.immichClient;
    if (!client) return;
    this.setAccounts({ syncing: true });
    try {
      const records = await fetchImmichPhotoRecords(client);
      this.immichRecords = records;
      void this.cache?.writeIndex('immich', records).catch(() => undefined);
      const version = knownVersion ?? this.state.state().immich.version;
      this.setAccounts({
        syncing: false,
        immich: {
          connected: true,
          serverUrl: client.baseUrl,
          ...(version ? { version } : {}),
          assetCount: records.length,
          lastSyncAt: Date.now(),
        },
      });
      this.recompute();
    } catch (error) {
      this.setAccounts({
        syncing: false,
        immich: { ...this.state.state().immich, error: reasonOf(error) },
      });
    }
  }

  disconnectImmich(): void {
    this.immichClient = null;
    this.immichRecords = [];
    this.setAccounts({ immich: { connected: false, serverUrl: '', assetCount: 0 } });
    this.recompute();
  }

  /** Reads the library of iCloud (incrementally when disk index exists, or full when requested). */
  syncICloud(full = false): Promise<void> {
    this.reading ??= this.readICloud(full).finally(() => {
      this.reading = undefined;
    });
    return this.reading;
  }

  private async readICloud(full: boolean): Promise<void> {
    const { apple } = this;
    if (!apple) return;
    // Wait for disk index hydration BEFORE deciding incremental vs full, so cached libraries never re-sync from scratch.
    await this.hydrated.catch(() => undefined);
    const accountName = apple.state.state().address;
    if (!accountName) return;
    const show = (patch: Partial<ICloudConnectionState>): void =>
      this.setAccounts({
        icloud: {
          connected: true,
          accountName,
          assetCount: this.icloudRecords.length,
          ...patch,
        },
      });
    if (full || !this.icloudRecords.length || this.cache?.iCloudCoverage?.() !== 'complete')
      this.setAccounts({ syncing: true });
    try {
      await scanPhotos(
        apple,
        this.cache,
        full,
        () => this.icloudRecords,
        (rows) => {
          this.icloudRecords = rows;
          show({});
          this.recompute();
        },
      );
      if (apple.state.state().address === accountName) {
        show({ lastSyncAt: Date.now() });
        if (this.cache) {
          this.warmAbort?.abort();
          this.warmAbort = new AbortController();
          void warmICloudThumbnails(apple, this.cache, this.icloudRecords, {
            limit: 80,
            ...(this.fetchFn ? { fetchFn: this.fetchFn } : {}),
            signal: this.warmAbort.signal,
          }).catch(() => undefined);
        }
      }
    } catch (error) {
      if (apple.state.state().address === accountName)
        show({ problem: error instanceof AppleError ? error.problem : 'server' });
    } finally {
      this.setAccounts({ syncing: false });
    }
  }

  private dropICloud(): void {
    this.icloudRecords = [];
    void this.cache?.writeIndex('icloud', []).catch(() => undefined);
    this.setAccounts({ icloud: NO_ACCOUNTS.icloud });
    this.recompute();
  }

  /** Pushes Hidden / Favorite / Deleted state changes back to iCloud & Immich. */
  protected async syncProviderFlag(
    photos: readonly UnifiedPhoto[],
    field: 'hidden' | 'favorite' | 'deleted',
    value: boolean,
  ): Promise<void> {
    if (field === 'hidden') {
      for (const photo of photos) {
        const cacheKey = this.cacheKeyOf(photo);
        if (value) this.remoteUrlCache.delete(cacheKey);
        void this.cache?.setHidden(cacheKey, value).catch(() => undefined);
      }
    }
    const next = await pushPhotoFlag({
      apple: this.apple,
      immich: this.immichClient,
      photos,
      icloudRecords: this.icloudRecords,
      field,
      value,
    });
    if (next) {
      this.icloudRecords = next;
      await this.cache
        ?.writeIndex('icloud', next, this.cache.iCloudCoverage?.())
        .catch(() => undefined);
    }
    if (field === 'hidden') await this.refreshCacheStats();
  }

  protected syncProviderHidden(photos: readonly UnifiedPhoto[], hidden: boolean): Promise<void> {
    return this.syncProviderFlag(photos, 'hidden', hidden);
  }

  private cacheKeyOf(photo: UnifiedPhoto): string {
    const immich = photo.refs.find(({ source }) => source === 'immich');
    return immich?.sourceId ?? photo.id;
  }

  /** Injects pre-fetched photo records directly (useful for local testing or custom bridges). */
  injectProviderRecords(source: 'immich' | 'icloud', records: readonly PhotoRecord[]): void {
    if (source === 'immich') {
      this.immichRecords = records;
      this.setAccounts({
        immich: {
          ...this.state.state().immich,
          connected: true,
          assetCount: records.length,
          lastSyncAt: Date.now(),
        },
      });
    } else {
      this.icloudRecords = records;
      this.setAccounts({
        icloud: {
          ...this.state.state().icloud,
          connected: true,
          assetCount: records.length,
          lastSyncAt: Date.now(),
        },
      });
    }
    this.recompute();
  }

  protected async syncAccounts(): Promise<void> {
    await Promise.all([
      this.immichClient ? this.syncImmich() : Promise.resolve(),
      this.apple?.state.state().step === 'in' ? this.syncICloud(true) : Promise.resolve(),
    ]);
  }

  /** The whole file of a photo that is kept elsewhere (with encrypted disk cache for Hidden). */
  protected async remoteBytes(photo: UnifiedPhoto, hidden = false): Promise<Uint8Array> {
    const key = this.cacheKeyOf(photo);
    const hit = await this.cache?.get('original', key, hidden).catch(() => null);
    if (hit) return hit.bytes;
    const immich = photo.refs.find(({ source }) => source === 'immich');
    let bytes: Uint8Array;
    let mime = photo.mimeType ?? 'image/jpeg';
    if (immich && this.immichClient) {
      const res = await this.immichClient.fetchAssetBytes(immich.sourceId, 'original');
      bytes = res.bytes;
      mime = res.mime;
    } else {
      const answer = await fetchPhoto(
        this.apple,
        photo,
        false,
        this.fetchFn,
        this.mergeRenewedICloud,
      );
      bytes = new Uint8Array(await answer.arrayBuffer());
      mime = answer.headers.get('content-type') ?? mime;
    }
    void this.cache
      ?.put('original', key, bytes, mime, hidden)
      .then(() => this.refreshCacheStats())
      .catch(() => undefined);
    return bytes;
  }

  private mergeRenewedICloud = (renewed: readonly PhotoRecord[]): void => {
    const { records, changed } = applyRenewedPhotos(this.icloudRecords, renewed);
    if (!changed) return;
    this.icloudRecords = records;
    // Debounce persisting large (40k+) indexes so scrolling never stalls on repeated JSON.stringify.
    if (this.indexFlushTimer !== undefined) clearTimeout(this.indexFlushTimer);
    this.indexFlushTimer = setTimeout(() => {
      this.indexFlushTimer = undefined;
      void this.cache
        ?.writeIndex('icloud', this.icloudRecords, this.cache.iCloudCoverage?.())
        .catch(() => undefined);
    }, 8_000);
  };

  preview(photo: UnifiedPhoto, signal: AbortSignal) {
    return preview(photo, signal, this.immichClient, this.fetchFn);
  }

  /** Synchronously checks RAM & on-disk thumbnail caches to avoid flashing placeholders. */
  peekThumbnail(photo: UnifiedPhoto): string | undefined {
    const key = this.cacheKeyOf(photo);
    const inRam = this.remoteUrlCache.get(key);
    if (inRam) return inRam;
    const diskPath = !photo.hidden ? this.cache?.peekPath?.('thumb', key, false) : null;
    if (diskPath) {
      this.rememberThumb(key, diskPath, false);
      return diskPath;
    }
    return undefined;
  }

  private rememberThumb(key: string, src: string, hidden: boolean): void {
    this.remoteUrlCache.set(key, src);
    if (hidden) this.hiddenRamKeys.add(key);
    const [oldest] = this.remoteUrlCache.keys();
    if (this.remoteUrlCache.size > THUMBNAILS && oldest !== undefined) {
      this.remoteUrlCache.delete(oldest);
      this.hiddenRamKeys.delete(oldest);
    }
  }

  /** The small picture of a photo kept elsewhere (disk file path on Linux, data URL for hidden/web). */
  async resolveThumbnail(
    photo: UnifiedPhoto,
    hidden = Boolean(photo.hidden),
  ): Promise<string | null> {
    const key = this.cacheKeyOf(photo);
    const cached = this.peekThumbnail(photo);
    if (cached) return cached;
    const inflightKey = `${hidden ? 'h' : 'v'}:${key}`;
    const existing = this.inflightThumbs.get(inflightKey);
    if (existing) return existing;
    const job = this.thumbLimiter
      .run(async (): Promise<string | null> => {
        const direct = !hidden ? this.cache?.peekPath?.('thumb', key, false) : null;
        if (direct) {
          this.rememberThumb(key, direct, false);
          return direct;
        }
        const immich = photo.refs.find(({ source }) => source === 'immich');
        const diskHit = await this.cache?.get('thumb', key, hidden).catch(() => null);
        let small: { readonly bytes: Uint8Array; readonly mime: string };
        if (diskHit) small = diskHit;
        else if (immich && this.immichClient) {
          small = await this.immichClient.fetchAssetBytes(immich.sourceId, 'thumbnail');
          await this.cache
            ?.put('thumb', key, small.bytes, small.mime, hidden)
            .catch(() => undefined);
        } else if (
          photo.primaryThumbnailUrl?.startsWith('http') ||
          photo.refs.some((ref) => ref.source === 'icloud')
        ) {
          const answer = await fetchPhoto(
            this.apple,
            photo,
            true,
            this.fetchFn,
            this.mergeRenewedICloud,
          );
          small = { bytes: new Uint8Array(await answer.arrayBuffer()), mime: 'image/jpeg' };
          await this.cache
            ?.put('thumb', key, small.bytes, small.mime, hidden)
            .catch(() => undefined);
        } else return null;
        const src =
          (!hidden ? this.cache?.peekPath?.('thumb', key, false) : null) ??
          bytesToDataUrl(small.bytes, small.mime);
        this.rememberThumb(key, src, hidden);
        return src;
      })
      .catch(() => null)
      .finally(() => {
        this.inflightThumbs.delete(inflightKey);
      });
    this.inflightThumbs.set(inflightKey, job);
    return job;
  }
}
