/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Value } from '../../core/value.js';
import { bytesToDataUrl } from '../media/types.js';
import {
  applePhotos,
  AppleError,
  ImmichClient,
  type AppleAccount,
  type AppleProblem,
  type ImmichConfig,
  type PhotoRecord,
  type UnifiedPhoto,
} from '../sync/index.js';

/** Small pictures that stay in memory. */
const THUMBNAILS = 800;

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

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
  readonly assetCount: number;
  readonly lastSyncAt?: number;
  readonly problem?: AppleProblem;
}

export interface AccountsState {
  readonly syncing: boolean;
  readonly immich: ImmichConnectionState;
  readonly icloud: ICloudConnectionState;
}

export const NO_ACCOUNTS: AccountsState = {
  syncing: false,
  immich: { connected: false, serverUrl: '', assetCount: 0 },
  icloud: { connected: false, accountName: '', assetCount: 0 },
};

/** The photos that are kept elsewhere: on an Immich server, and in iCloud. */
export abstract class PhotoAccounts<State extends AccountsState> {
  abstract readonly state: Value<State>;
  protected immichRecords: readonly PhotoRecord[] = [];
  protected icloudRecords: readonly PhotoRecord[] = [];
  private immichClient: ImmichClient | null = null;
  private reading: Promise<void> | undefined;
  private readonly remoteUrlCache = new Map<string, string>();

  constructor(
    private readonly fetchFn: typeof fetch | undefined,
    /** The Apple Account of the system. Nobody signs in to one here. */
    readonly apple: AppleAccount | undefined,
  ) {}

  /** Follows the Apple Account: its photos come with it and leave with it. */
  protected followApple(): () => void {
    return (
      this.apple?.follow((address) => {
        if (address) void this.syncICloud();
        else this.dropICloud();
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

  /** Reads the library of iCloud again. */
  syncICloud(): Promise<void> {
    this.reading ??= this.readICloud().finally(() => {
      this.reading = undefined;
    });
    return this.reading;
  }

  private async readICloud(): Promise<void> {
    const { apple } = this;
    if (!apple) return;
    const accountName = apple.state.state().address;
    const show = (patch: Partial<ICloudConnectionState>): void =>
      this.setAccounts({
        icloud: {
          connected: true,
          accountName,
          assetCount: this.icloudRecords.length,
          ...patch,
        },
      });
    this.setAccounts({ syncing: true });
    try {
      const found: PhotoRecord[] = [];
      for await (const page of applePhotos(apple)) {
        if (apple.state.state().address !== accountName) return;
        found.push(...page);
        // While it is read for the first time all that has come is shown.
        if (found.length <= this.icloudRecords.length) continue;
        this.icloudRecords = [...found];
        show({});
        this.recompute();
      }
      this.icloudRecords = found;
      show({ lastSyncAt: Date.now() });
      this.recompute();
    } catch (error) {
      show({ problem: error instanceof AppleError ? error.problem : 'server' });
    } finally {
      this.setAccounts({ syncing: false });
    }
  }

  private dropICloud(): void {
    this.icloudRecords = [];
    this.setAccounts({ icloud: NO_ACCOUNTS.icloud });
    this.recompute();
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
      this.apple?.state.state().step === 'in' ? this.syncICloud() : Promise.resolve(),
    ]);
  }

  /** The whole file of a photo that is kept elsewhere. */
  protected async remoteBytes(photo: UnifiedPhoto): Promise<Uint8Array> {
    const immich = photo.refs.find(({ source }) => source === 'immich');
    if (immich && this.immichClient)
      return (await this.immichClient.fetchAssetBytes(immich.sourceId, 'original')).bytes;
    const url = photo.primaryOriginalUrl ?? photo.primaryThumbnailUrl;
    if (url === undefined) throw new Error('This photo is not here.');
    const answer = await (this.fetchFn ?? fetch)(url);
    if (!answer.ok) throw new Error(`The photo did not come (${answer.status}).`);
    return new Uint8Array(await answer.arrayBuffer());
  }

  /** The small picture of a photo that is kept elsewhere, as a data URL. */
  async resolveThumbnail(photo: UnifiedPhoto): Promise<string | null> {
    const immich = photo.refs.find(({ source }) => source === 'immich');
    const key = immich?.sourceId ?? photo.id;
    const cached = this.remoteUrlCache.get(key);
    if (cached) return cached;
    try {
      let small: { readonly bytes: Uint8Array; readonly mime: string };
      if (immich && this.immichClient)
        small = await this.immichClient.fetchAssetBytes(immich.sourceId, 'thumbnail');
      else if (photo.primaryThumbnailUrl?.startsWith('http')) {
        const answer = await (this.fetchFn ?? fetch)(photo.primaryThumbnailUrl);
        if (!answer.ok) return null;
        small = { bytes: new Uint8Array(await answer.arrayBuffer()), mime: 'image/jpeg' };
      } else return null;
      const url = bytesToDataUrl(small.bytes, small.mime);
      this.remoteUrlCache.set(key, url);
      const [oldest] = this.remoteUrlCache.keys();
      if (this.remoteUrlCache.size > THUMBNAILS && oldest !== undefined)
        this.remoteUrlCache.delete(oldest);
      return url;
    } catch {
      // The tile stays as it is, and the photo is asked for again when it is next seen.
      return null;
    }
  }
}
