/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  MusicAlbum,
  MusicArtist,
  MusicConcert,
  MusicSocialLink,
  MusicTrack,
} from './types.js';

/** Wire DTOs, proxy helpers, and mappers for the `rsnra.link` REST v1 & `auth-api.rsnra.com` APIs. */

export const RSNRA_API_BASE = 'https://api.rsnra.link/v1';
export const RSNRA_WEB_BASE = 'https://rsnra.link';
export const RSNRA_AUTH_BASE = 'https://auth.rsnra.com';
export const RSNRA_AUTH_API_BASE = 'https://auth-api.rsnra.com/v1';
export const RSNRA_CALLBACK_URI = 'https://rsnra.link/auth/callback';
export const RSNRA_OAUTH_CLIENT_ID = 'rsnra-link';

export interface RsnraArtistDto {
  readonly id: number;
  readonly slug: string;
  readonly name: string;
  readonly bio: string | null;
  readonly avatarUrl: string | null;
  readonly websiteUrl: string | null;
  readonly socialLinks: string | null;
  readonly genres?: string | null;
  readonly isPublic?: boolean;
}

export interface RsnraTrackDto {
  readonly id: number;
  readonly releaseId?: number;
  readonly title: string;
  readonly number: number;
  readonly audioUrl: string | null;
  readonly lyricsOffsetMs?: number;
}

export interface RsnraReleaseDto {
  readonly id: number;
  readonly artistId?: number;
  readonly artistSlug?: string;
  readonly artistName?: string;
  readonly title: string;
  readonly slug?: string | null;
  readonly type: string;
  readonly releaseDate: string;
  readonly coverUrl: string | null;
  readonly customCoverUrl?: string | null;
  readonly audioUrl: string | null;
  readonly tracks?: readonly RsnraTrackDto[];
}

export interface RsnraProjectedTrackDto {
  readonly id: number;
  readonly releaseId: number;
  readonly releaseTitle: string;
  readonly releaseSlug: string | null;
  readonly artistId: number;
  readonly artistName: string;
  readonly artistSlug: string;
  readonly title: string;
  readonly number: number;
  readonly audioUrl: string | null;
  readonly coverUrl: string | null;
}

export interface RsnraConcertDto {
  readonly id: number;
  readonly title: string;
  readonly venueName: string;
  readonly city: string;
  readonly country: string | null;
  readonly startsAt: string;
  readonly ticketUrl: string | null;
}

export interface RsnraUserProfile {
  readonly id: number;
  readonly email: string;
  readonly displayName: string | null;
  readonly avatarUrl: string | null;
  readonly handle: string | null;
}

/** True when running inside a browser page served over HTTP(S) where `/__kgx_proxy` avoids CORS. */
export function isBrowserHttpOrigin(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.location === 'object' &&
    (window.location.protocol === 'http:' || window.location.protocol === 'https:')
  );
}

/** Wraps an external `http(s)` URL through the Studio dev proxy when active. */
export function wrapWithDevProxy(url: string, enabled: boolean): string {
  if (!enabled) return url;
  if (!url.startsWith('http://') && !url.startsWith('https://')) return url;
  return `/__kgx_proxy?url=${encodeURIComponent(url)}`;
}

export function qualityFromUrl(url: string | undefined): string {
  const low = (url ?? '').toLowerCase();
  if (low.includes('.flac')) return 'Lossless FLAC';
  if (low.includes('.wav') || low.includes('.aiff')) return 'Hi-Res PCM';
  if (low.includes('.m4a') || low.includes('.alac')) return 'ALAC / AAC';
  if (low.includes('.opus') || low.includes('.ogg')) return 'Opus';
  return '320 kbps';
}

export function parseJsonArray<T>(raw: string | null | undefined): readonly T[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as readonly T[]) : [];
  } catch {
    return [];
  }
}

export interface RsnraMapCtx {
  readonly webBase: string;
  readonly savedIds: ReadonlySet<number>;
  readonly resolveAsset: (raw: string | null | undefined) => string | undefined;
}

export function mapRsnraArtist(
  a: RsnraArtistDto,
  concerts: readonly MusicConcert[],
  ctx: RsnraMapCtx,
): MusicArtist {
  const socialLinks = parseJsonArray<MusicSocialLink>(a.socialLinks);
  const genres = parseJsonArray<string>(a.genres);
  const merchUrl =
    socialLinks.find((l) => /merch|shop|store/i.test(l.label) || l.icon === 'bandcamp')?.url ??
    a.websiteUrl ??
    undefined;
  const avatarUrl = ctx.resolveAsset(a.avatarUrl);
  return {
    id: `rsnra:artist:${a.slug}`,
    source: 'rsnra',
    sourceId: String(a.id),
    name: a.name,
    slug: a.slug,
    ...(a.bio ? { bio: a.bio } : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
    profileUrl: `${ctx.webBase}/${a.slug}`,
    ...(merchUrl ? { merchUrl } : {}),
    genres,
    socialLinks,
    concerts,
  };
}

export function mapRsnraProjectedTrack(t: RsnraProjectedTrackDto, ctx: RsnraMapCtx): MusicTrack {
  const streamUrl = ctx.resolveAsset(t.audioUrl);
  const artworkUrl = ctx.resolveAsset(t.coverUrl);
  return {
    id: `rsnra:track:${t.id}`,
    source: 'rsnra',
    sourceId: String(t.id),
    title: t.title,
    artist: t.artistName,
    artistId: `rsnra:artist:${t.artistSlug}`,
    artistSlug: t.artistSlug,
    album: t.releaseTitle,
    albumId: `rsnra:release:${t.releaseId}`,
    trackNumber: t.number,
    discNumber: 1,
    durationMs: 0,
    ...(artworkUrl ? { artworkUrl } : {}),
    ...(streamUrl ? { streamUrl } : {}),
    qualityBadge: qualityFromUrl(t.audioUrl ?? streamUrl),
    bitrateKbps: 320,
    liked: ctx.savedIds.has(t.id),
    downloaded: false,
    lyricsOffsetMs: 0,
    externalUrl: `${ctx.webBase}/${t.artistSlug}/${t.releaseSlug ?? t.releaseId}`,
    rsnraTrackId: t.id,
    rsnraReleaseId: t.releaseId,
    rsnraArtistId: t.artistId,
  };
}

export function mapRsnraRelease(
  rel: RsnraReleaseDto,
  artistName: string,
  artistSlug: string,
  artistId: number | undefined,
  ctx: RsnraMapCtx,
): MusicAlbum {
  const artworkUrl = ctx.resolveAsset(rel.customCoverUrl ?? rel.coverUrl);
  const externalUrl = `${ctx.webBase}/${artistSlug}/${rel.slug ?? rel.id}`;
  const year = Number.parseInt(rel.releaseDate.slice(0, 4), 10);
  const tracks: MusicTrack[] = (rel.tracks ?? []).map((tr) => {
    const rawAudio = tr.audioUrl ?? rel.audioUrl;
    const streamUrl = ctx.resolveAsset(rawAudio);
    return {
      id: `rsnra:track:${tr.id}`,
      source: 'rsnra',
      sourceId: String(tr.id),
      title: tr.title,
      artist: artistName,
      artistId: `rsnra:artist:${artistSlug}`,
      artistSlug,
      album: rel.title,
      albumId: `rsnra:release:${rel.id}`,
      trackNumber: tr.number,
      discNumber: 1,
      durationMs: 0,
      ...(artworkUrl ? { artworkUrl } : {}),
      ...(streamUrl ? { streamUrl } : {}),
      qualityBadge: qualityFromUrl(rawAudio ?? streamUrl),
      bitrateKbps: 320,
      ...(Number.isFinite(year) ? { year } : {}),
      liked: ctx.savedIds.has(tr.id),
      downloaded: false,
      lyricsOffsetMs: tr.lyricsOffsetMs ?? 0,
      externalUrl,
      rsnraTrackId: tr.id,
      rsnraReleaseId: rel.id,
      ...(artistId !== undefined ? { rsnraArtistId: artistId } : {}),
    };
  });
  return {
    id: `rsnra:release:${rel.id}`,
    source: 'rsnra',
    sourceId: String(rel.id),
    title: rel.title,
    artist: artistName,
    artistSlug,
    releaseType: rel.type,
    releaseDate: rel.releaseDate,
    ...(artworkUrl ? { artworkUrl } : {}),
    genres: [],
    tracks,
    externalUrl,
  };
}
