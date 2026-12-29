/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Value } from '../../core/value.js';
import { bytesToDataUrl } from '../media/types.js';
import {
  ICloudPhotosClient,
  ImmichClient,
  signInAppleICloud,
  verifyApple2FA,
  type AppleICloudSession,
  type ApplePending2FA,
  type ImmichConfig,
  type PhotoRecord,
  type UnifiedPhoto,
} from '../sync/index.js';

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
  readonly fullName?: string;
  readonly pending2FA: ApplePending2FA | null;
  readonly assetCount: number;
  readonly lastSyncAt?: number;
  readonly error?: string;
}

export interface AccountsState {
  readonly syncing: boolean;
  readonly immich: ImmichConnectionState;
  readonly icloud: ICloudConnectionState;
}

export const NO_ACCOUNTS: AccountsState = {
  syncing: false,
  immich: { connected: false, serverUrl: '', assetCount: 0 },
  icloud: { connected: false, accountName: '', pending2FA: null, assetCount: 0 },
};

/** The photos that are kept elsewhere: on an Immich server, and in iCloud. */
export abstract class PhotoAccounts<State extends AccountsState> {
  abstract readonly state: Value<State>;
  protected immichRecords: readonly PhotoRecord[] = [];
  protected icloudRecords: readonly PhotoRecord[] = [];
  private immichClient: ImmichClient | null = null;
  private icloudClient: ICloudPhotosClient | null = null;
  private readonly remoteUrlCache = new Map<string, string>();

  constructor(private readonly fetchFn: typeof fetch | undefined) {}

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

  /** Step 1 of iCloud Photos sign-in via Apple GSA-SRP6a. */
  async beginICloudSignIn(
    accountName: string,
    password: string,
    proxyUrl?: string,
  ): Promise<'authenticated' | '2fa-required' | 'error'> {
    this.setAccounts({
      syncing: true,
      icloud: { ...this.state.state().icloud, accountName, error: undefined },
    });
    try {
      const result = await signInAppleICloud(accountName, password, {
        ...(proxyUrl !== undefined ? { proxyUrl } : {}),
        ...(this.fetchFn ? { fetchFn: this.fetchFn } : {}),
      });
      if (result.status === '2fa-required') {
        this.setAccounts({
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
      this.setAccounts({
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
    this.setAccounts({ syncing: true, icloud: { ...this.state.state().icloud, error: undefined } });
    try {
      const session = await verifyApple2FA(
        pending,
        code,
        this.fetchFn ? { fetchFn: this.fetchFn } : {},
      );
      await this.connectICloudSession(session);
      return true;
    } catch (error) {
      this.setAccounts({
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
    this.setAccounts({ syncing: true });
    try {
      const records = await client.listPhotos({ offset: 0, limit: 250 });
      this.icloudRecords = records;
      this.setAccounts({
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
      this.setAccounts({
        syncing: false,
        icloud: { ...this.state.state().icloud, error: reasonOf(error) },
      });
    }
  }

  disconnectICloud(): void {
    this.icloudClient = null;
    this.icloudRecords = [];
    this.setAccounts({
      icloud: { connected: false, accountName: '', pending2FA: null, assetCount: 0 },
    });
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
      this.icloudClient ? this.syncICloud() : Promise.resolve(),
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
}
