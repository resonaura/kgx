/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import { mediaKindOf, mimeOf, type MediaBridge } from '../media/types.js';
import {
  ICloudPhotosClient,
  ImmichClient,
  deduplicatePhotos,
  signInAppleICloud,
  verifyApple2FA,
  type AppleICloudSession,
  type ApplePending2FA,
  type DeduplicationStats,
  type ImmichConfig,
  type PhotoRecord,
  type UnifiedPhoto,
} from '../sync/index.js';

export type PhotosFilter =
  | 'all'
  | 'favorites'
  | 'videos'
  | 'deduplicated'
  | 'local'
  | 'immich'
  | 'icloud'
  | `album:${string}`;

export interface ImmichConnectionState {
  readonly connected: boolean;
  readonly serverUrl: string;
  readonly version?: string;
  readonly assetCount: number;
  readonly lastSyncAt?: number;
  readonly error?: string;
}

export interface ICloudConnectionState {
  readonly connected: boolean;
  readonly accountName: string;
  readonly fullName?: string;
  readonly pending2FA: ApplePending2FA | null;
  readonly assetCount: number;
  readonly lastSyncAt?: number;
  readonly error?: string;
}

export interface PhotosViewState {
  readonly filter: PhotosFilter;
  readonly query: string;
  readonly tileSize: number;
  readonly selectedId: string | null;
  readonly accountsOpen: boolean;
  readonly syncing: boolean;
  readonly notice: string | null;
  readonly photos: readonly UnifiedPhoto[];
  readonly albums: readonly string[];
  readonly stats: DeduplicationStats;
  readonly immich: ImmichConnectionState;
  readonly icloud: ICloudConnectionState;
}

const EMPTY_STATS: DeduplicationStats = {
  totalInput: 0,
  uniqueCount: 0,
  duplicatesRemoved: 0,
  byReason: { checksum: 0, 'filename-time-dims': 0, 'exif-time-dims': 0 },
  crossProviderDuplicates: 0,
};

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return `data:${mime};base64,${btoa(bin)}`;
}

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export interface PhotosSessionOptions {
  readonly media?: MediaBridge;
  readonly onOpenInViewer?: (path: string) => void;
  readonly fetchFn?: typeof fetch;
}

/**
 * Application session for YuzuOS `Photos`, aggregating Local `/Pictures`, Immich, and iCloud
 * Photos through live multi-tier deduplication while preserving all source badges and favorites.
 */
export class PhotosSession {
  readonly state = createValue<PhotosViewState>({
    filter: 'all',
    query: '',
    tileSize: 164,
    selectedId: null,
    accountsOpen: false,
    syncing: false,
    notice: null,
    photos: [],
    albums: [],
    stats: EMPTY_STATS,
    immich: { connected: false, serverUrl: '', assetCount: 0 },
    icloud: { connected: false, accountName: '', pending2FA: null, assetCount: 0 },
  });

  private readonly media: MediaBridge | undefined;
  private readonly onOpenInViewer: ((path: string) => void) | undefined;
  private readonly fetchFn: typeof fetch | undefined;
  private immichClient: ImmichClient | null = null;
  private icloudClient: ICloudPhotosClient | null = null;
  private localRecords: readonly PhotoRecord[] = [];
  private immichRecords: readonly PhotoRecord[] = [];
  private icloudRecords: readonly PhotoRecord[] = [];
  private readonly favoriteOverrides = new Map<string, boolean>();
  private readonly localUrlCache = new Map<string, string>();
  private readonly remoteUrlCache = new Map<string, string>();

  constructor(options: PhotosSessionOptions = {}) {
    this.media = options.media;
    this.onOpenInViewer = options.onOpenInViewer;
    this.fetchFn = options.fetchFn;
    if (this.media) void this.loadLocal();
  }

  set(patch: Partial<PhotosViewState>): void {
    this.state.set((prev) => ({ ...prev, ...patch }));
  }

  private recompute(): void {
    const merged = [...this.localRecords, ...this.immichRecords, ...this.icloudRecords];
    const dedup = deduplicatePhotos(merged);
    const photos = dedup.photos.map((photo) => {
      const fav = this.favoriteOverrides.get(photo.id);
      return fav !== undefined ? { ...photo, favorite: fav } : photo;
    });
    const albumSet = new Set<string>();
    for (const p of photos) for (const a of p.albums) albumSet.add(a);

    this.set({
      photos,
      albums: [...albumSet].sort((a, b) => a.localeCompare(b)),
      stats: dedup.stats,
    });
  }

  /** Loads images and videos from the system `MediaBridge` (`/Pictures` & `/Videos`). */
  async loadLocal(): Promise<void> {
    const media = this.media;
    if (!media?.folders || !media.list) return;
    const folders = media.folders().filter((f) => /pictures|videos/i.test(f.label));
    const records: PhotoRecord[] = [];
    for (const folder of folders) {
      let entries;
      try {
        entries = await media.list(folder.id);
      } catch {
        continue;
      }
      for (const entry of entries) {
        const kind = mediaKindOf(entry.name);
        if (kind !== 'image' && kind !== 'video') continue;
        let thumbUrl = this.localUrlCache.get(entry.id);
        if (!thumbUrl && kind === 'image') {
          try {
            const bytes = await media.read(entry.id);
            thumbUrl = bytesToDataUrl(bytes, mimeOf(entry.name));
            this.localUrlCache.set(entry.id, thumbUrl);
          } catch {
            // Keep placeholder fallback if bytes fail to read.
          }
        }
        records.push({
          id: `local:${entry.id}`,
          source: 'local',
          sourceId: entry.id,
          filename: entry.name,
          mimeType: mimeOf(entry.name),
          mediaType: kind,
          takenAt: entry.modified ?? Date.now(),
          ...(entry.size !== undefined ? { fileSize: entry.size } : {}),
          favorite: false,
          albums: [folder.label],
          ...(thumbUrl ? { thumbnailUrl: thumbUrl, originalUrl: thumbUrl } : {}),
          localPath: entry.id,
        });
      }
    }
    this.localRecords = records;
    this.recompute();
  }

  /** Connects to an Immich server, validates connectivity, and pulls assets + albums. */
  async connectImmich(config: Omit<ImmichConfig, 'fetchFn'>): Promise<void> {
    this.set({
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
      this.set({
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
    this.set({ syncing: true });
    try {
      const [{ items }, albums] = await Promise.all([
        client.listAssets({ page: 1, size: 250 }),
        client.listAlbums().catch(() => []),
      ]);
      const albumsByAsset = new Map<string, string[]>();
      for (const album of albums) {
        for (const a of album.assets ?? []) {
          const list = albumsByAsset.get(a.id) ?? [];
          list.push(album.albumName);
          albumsByAsset.set(a.id, list);
        }
      }
      const records: PhotoRecord[] = [];
      for (const item of items) {
        if (item.type !== 'IMAGE' && item.type !== 'VIDEO') continue;
        const parsedTime = Date.parse(
          item.exifInfo?.dateTimeOriginal ?? item.localDateTime ?? item.fileCreatedAt,
        );
        const locationParts = [item.exifInfo?.city, item.exifInfo?.country].filter(Boolean);
        records.push({
          id: `immich:${item.id}`,
          source: 'immich',
          sourceId: item.id,
          filename: item.originalFileName,
          ...(item.originalMimeType ? { mimeType: item.originalMimeType } : {}),
          mediaType: item.type === 'VIDEO' ? 'video' : 'image',
          takenAt: Number.isFinite(parsedTime) ? parsedTime : Date.now(),
          ...(item.exifInfo?.exifImageWidth ? { width: item.exifInfo.exifImageWidth } : {}),
          ...(item.exifInfo?.exifImageHeight ? { height: item.exifInfo.exifImageHeight } : {}),
          ...(item.exifInfo?.fileSizeInByte ? { fileSize: item.exifInfo.fileSizeInByte } : {}),
          ...(item.checksum ? { checksum: item.checksum } : {}),
          ...(item.exifInfo?.make ? { cameraMake: item.exifInfo.make } : {}),
          ...(item.exifInfo?.model ? { cameraModel: item.exifInfo.model } : {}),
          ...(locationParts.length > 0 ? { locationLabel: locationParts.join(', ') } : {}),
          favorite: item.isFavorite,
          albums: albumsByAsset.get(item.id) ?? [],
          thumbnailUrl: client.thumbnailUrl(item.id, 'thumbnail'),
          originalUrl: client.originalUrl(item.id),
        });
      }
      this.immichRecords = records;
      const version = knownVersion ?? this.state.state().immich.version;
      this.set({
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
      this.set({
        syncing: false,
        immich: { ...this.state.state().immich, error: reasonOf(error) },
      });
    }
  }

  disconnectImmich(): void {
    this.immichClient = null;
    this.immichRecords = [];
    this.set({ immich: { connected: false, serverUrl: '', assetCount: 0 } });
    this.recompute();
  }

  /** Step 1 of iCloud Photos sign-in via Apple GSA-SRP6a. */
  async beginICloudSignIn(
    accountName: string,
    password: string,
    proxyUrl?: string,
  ): Promise<'authenticated' | '2fa-required' | 'error'> {
    this.set({
      syncing: true,
      icloud: { ...this.state.state().icloud, accountName, error: undefined },
    });
    try {
      const result = await signInAppleICloud(accountName, password, {
        ...(proxyUrl !== undefined ? { proxyUrl } : {}),
        ...(this.fetchFn ? { fetchFn: this.fetchFn } : {}),
      });
      if (result.status === '2fa-required') {
        this.set({
          syncing: false,
          icloud: {
            connected: false,
            accountName,
            pending2FA: result,
            assetCount: 0,
          },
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
          accountName,
          pending2FA: null,
          assetCount: 0,
          error: reasonOf(error),
        },
      });
      return 'error';
    }
  }

  /** Step 2 of iCloud Photos sign-in: submits the 6-digit Apple 2FA trusted-device code. */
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

  /** Connects directly using an existing `AppleICloudSession` (or shared session from Notes). */
  async connectICloudSession(session: AppleICloudSession): Promise<void> {
    this.icloudClient = new ICloudPhotosClient(session, this.fetchFn);
    await this.syncICloud();
  }

  async syncICloud(): Promise<void> {
    const client = this.icloudClient;
    if (!client) return;
    this.set({ syncing: true });
    try {
      const records = await client.listPhotos({ offset: 0, limit: 250 });
      this.icloudRecords = records;
      this.set({
        syncing: false,
        icloud: {
          connected: true,
          accountName: client.session.accountName,
          ...(client.session.fullName ? { fullName: client.session.fullName } : {}),
          pending2FA: null,
          assetCount: records.length,
          lastSyncAt: Date.now(),
        },
      });
      this.recompute();
    } catch (error) {
      this.set({
        syncing: false,
        icloud: { ...this.state.state().icloud, error: reasonOf(error) },
      });
    }
  }

  disconnectICloud(): void {
    this.icloudClient = null;
    this.icloudRecords = [];
    this.set({
      icloud: { connected: false, accountName: '', pending2FA: null, assetCount: 0 },
    });
    this.recompute();
  }

  /** Injects pre-fetched photo records directly (useful for local testing or custom bridges). */
  injectProviderRecords(source: 'immich' | 'icloud', records: readonly PhotoRecord[]): void {
    if (source === 'immich') {
      this.immichRecords = records;
      this.set({
        immich: {
          ...this.state.state().immich,
          connected: true,
          assetCount: records.length,
          lastSyncAt: Date.now(),
        },
      });
    } else {
      this.icloudRecords = records;
      this.set({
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

  async refreshAll(): Promise<void> {
    await Promise.all([
      this.loadLocal(),
      this.immichClient ? this.syncImmich() : Promise.resolve(),
      this.icloudClient ? this.syncICloud() : Promise.resolve(),
    ]);
  }

  toggleFavorite(id: string): void {
    const current = this.state.state().photos.find((p) => p.id === id);
    if (!current) return;
    this.favoriteOverrides.set(id, !current.favorite);
    this.recompute();
  }

  /** Loads an authenticated Immich thumbnail data URL when an image cannot use direct cookie auth. */
  async resolveImmichThumbnail(photo: UnifiedPhoto): Promise<string | null> {
    const ref = photo.refs.find((r) => r.source === 'immich');
    if (!ref || !this.immichClient) return null;
    const cached = this.remoteUrlCache.get(ref.sourceId);
    if (cached) return cached;
    try {
      const { bytes, mime } = await this.immichClient.fetchAssetBytes(ref.sourceId, 'thumbnail');
      const dataUrl = bytesToDataUrl(bytes, mime);
      this.remoteUrlCache.set(ref.sourceId, dataUrl);
      return dataUrl;
    } catch {
      return null;
    }
  }

  canOpenInViewer(photo: UnifiedPhoto): boolean {
    return Boolean(photo.localPath && this.onOpenInViewer);
  }

  openInViewer(photo: UnifiedPhoto): void {
    if (photo.localPath) this.onOpenInViewer?.(photo.localPath);
  }

  filteredPhotos(): readonly UnifiedPhoto[] {
    const { photos, filter, query } = this.state.state();
    const q = query.trim().toLowerCase();
    return photos.filter((photo) => {
      if (filter === 'favorites' && !photo.favorite) return false;
      if (filter === 'videos' && photo.mediaType !== 'video') return false;
      if (
        filter === 'deduplicated' &&
        photo.sources.length < 2 &&
        photo.matchReasons.length === 0
      ) {
        return false;
      }
      if (filter === 'local' && !photo.sources.includes('local')) return false;
      if (filter === 'immich' && !photo.sources.includes('immich')) return false;
      if (filter === 'icloud' && !photo.sources.includes('icloud')) return false;
      if (filter.startsWith('album:')) {
        const album = filter.slice(6);
        if (!photo.albums.includes(album)) return false;
      }
      if (q !== '') {
        const hay =
          `${photo.filename} ${photo.locationLabel ?? ''} ${photo.cameraModel ?? ''} ${photo.albums.join(' ')} ${photo.sources.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }
}
