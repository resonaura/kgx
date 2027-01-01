/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { resolveProxiedUrl } from './proxy.js';

/**
 * Immich REST API client (`x-api-key` authentication, metadata search, albums, thumbnails, and
 * original downloads). Never logs or persists API keys into error messages.
 */

export interface ImmichConfig {
  readonly serverUrl: string;
  readonly apiKey: string;
  readonly proxyUrl?: string;
  readonly fetchFn?: typeof fetch;
}

export interface ImmichExifInfo {
  readonly exifImageWidth?: number;
  readonly exifImageHeight?: number;
  readonly fileSizeInByte?: number;
  readonly dateTimeOriginal?: string;
  readonly make?: string;
  readonly model?: string;
  readonly city?: string;
  readonly country?: string;
  readonly latitude?: number;
  readonly longitude?: number;
}

export interface ImmichAsset {
  readonly id: string;
  readonly checksum: string;
  readonly originalFileName: string;
  readonly originalMimeType?: string;
  readonly fileCreatedAt: string;
  readonly localDateTime?: string;
  readonly type: 'IMAGE' | 'VIDEO' | 'AUDIO' | 'OTHER';
  readonly isFavorite: boolean;
  readonly isArchived?: boolean;
  readonly duration?: string;
  readonly exifInfo?: ImmichExifInfo;
}

export interface ImmichAlbum {
  readonly id: string;
  readonly albumName: string;
  readonly description?: string;
  readonly assetCount: number;
  readonly albumThumbnailAssetId?: string | null;
  readonly assets?: readonly ImmichAsset[];
}

export interface ImmichServerInfo {
  readonly ok: boolean;
  readonly version?: string;
}

const normalizeBaseUrl = (url: string): string =>
  url
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api$/, '');

export class ImmichClient {
  readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly proxyUrl: string | undefined;
  private readonly fetchFn: typeof fetch;

  constructor(config: ImmichConfig) {
    this.baseUrl = normalizeBaseUrl(config.serverUrl);
    this.apiKey = config.apiKey.trim();
    this.proxyUrl = config.proxyUrl;
    this.fetchFn = config.fetchFn ?? globalThis.fetch.bind(globalThis);
  }

  private headers(json = true): Record<string, string> {
    return {
      Accept: 'application/json',
      'x-api-key': this.apiKey,
      ...(json ? { 'Content-Type': 'application/json' } : {}),
    };
  }

  private async requestJson<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.fetchFn(resolveProxiedUrl(`${this.baseUrl}/api${path}`, this.proxyUrl), {
      ...init,
      headers: { ...this.headers(init?.body !== undefined), ...init?.headers },
    });
    if (!res.ok) {
      throw new Error(`Immich request failed (${res.status} ${res.statusText}) on ${path}`);
    }
    return (await res.json()) as T;
  }

  /** Pings the Immich server (`GET /api/server/ping` + optional `/api/server/about`). */
  async ping(): Promise<ImmichServerInfo> {
    const pingRes = await this.requestJson<{ readonly res?: string }>('/server/ping');
    if (pingRes.res !== 'pong') return { ok: false };
    try {
      const about = await this.requestJson<{ readonly version?: string }>('/server/about');
      return { ok: true, ...(about.version ? { version: about.version } : {}) };
    } catch {
      return { ok: true };
    }
  }

  /** Lists photo/video assets via Immich v2 metadata search (`POST /api/search/metadata`). */
  async listAssets(options?: {
    readonly page?: number;
    readonly size?: number;
    readonly isFavorite?: boolean;
    readonly isArchived?: boolean;
    readonly type?: 'IMAGE' | 'VIDEO';
  }): Promise<{ readonly items: readonly ImmichAsset[]; readonly nextPage: number | null }> {
    const body = {
      page: options?.page ?? 1,
      size: options?.size ?? 250,
      withExif: true,
      isTrashed: false,
      ...(options?.isFavorite !== undefined ? { isFavorite: options.isFavorite } : {}),
      ...(options?.isArchived !== undefined ? { isArchived: options.isArchived } : {}),
      ...(options?.type ? { type: options.type } : {}),
    };
    const data = await this.requestJson<{
      readonly assets?: {
        readonly items?: readonly ImmichAsset[];
        readonly nextPage?: string | number | null;
      };
    }>('/search/metadata', { method: 'POST', body: JSON.stringify(body) });
    const items = data.assets?.items ?? [];
    const rawNext = data.assets?.nextPage;
    const parsedNext =
      typeof rawNext === 'number'
        ? rawNext
        : typeof rawNext === 'string' && rawNext !== ''
          ? Number.parseInt(rawNext, 10)
          : null;
    return {
      items,
      nextPage: parsedNext !== null && Number.isFinite(parsedNext) ? parsedNext : null,
    };
  }

  /** Archives or unarchives assets in Immich (maps to YuzuOS Photos Hidden album). */
  async setArchived(ids: readonly string[], isArchived: boolean): Promise<void> {
    if (ids.length === 0) return;
    await this.fetchFn(resolveProxiedUrl(`${this.baseUrl}/api/assets`, this.proxyUrl), {
      method: 'PUT',
      headers: this.headers(true),
      body: JSON.stringify({ ids, isArchived }),
    }).then((res) => {
      if (!res.ok) throw new Error(`Immich archive update failed (${res.status})`);
    });
  }

  /** Updates favorite flag on Immich assets. */
  async setFavorite(ids: readonly string[], isFavorite: boolean): Promise<void> {
    if (ids.length === 0) return;
    await this.fetchFn(resolveProxiedUrl(`${this.baseUrl}/api/assets`, this.proxyUrl), {
      method: 'PUT',
      headers: this.headers(true),
      body: JSON.stringify({ ids, isFavorite }),
    }).then((res) => {
      if (!res.ok) throw new Error(`Immich favorite update failed (${res.status})`);
    });
  }

  /** Lists user albums (`GET /api/albums`). */
  async listAlbums(): Promise<readonly ImmichAlbum[]> {
    return this.requestJson<readonly ImmichAlbum[]>('/albums');
  }

  /** Returns the direct Immich thumbnail URL for an asset. */
  thumbnailUrl(assetId: string, size: 'thumbnail' | 'preview' = 'thumbnail'): string {
    return `${this.baseUrl}/api/assets/${encodeURIComponent(assetId)}/thumbnail?size=${size}`;
  }

  /** Returns the direct Immich original asset download URL. */
  originalUrl(assetId: string): string {
    return `${this.baseUrl}/api/assets/${encodeURIComponent(assetId)}/original`;
  }

  /** Fetches raw thumbnail or original bytes with `x-api-key` authentication. */
  async fetchAssetBytes(
    assetId: string,
    variant: 'thumbnail' | 'preview' | 'original' = 'thumbnail',
  ): Promise<{ readonly bytes: Uint8Array; readonly mime: string }> {
    const url =
      variant === 'original' ? this.originalUrl(assetId) : this.thumbnailUrl(assetId, variant);
    const res = await this.fetchFn(resolveProxiedUrl(url, this.proxyUrl), {
      headers: { 'x-api-key': this.apiKey },
    });
    if (!res.ok) throw new Error(`Immich asset download failed (${res.status})`);
    const mime = res.headers.get('content-type') ?? 'image/jpeg';
    return { bytes: new Uint8Array(await res.arrayBuffer()), mime };
  }
}
