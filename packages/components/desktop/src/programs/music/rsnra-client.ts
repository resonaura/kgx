/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  isBrowserHttpOrigin,
  mapRsnraArtist,
  mapRsnraProjectedTrack,
  mapRsnraRelease,
  RSNRA_API_BASE,
  RSNRA_AUTH_API_BASE,
  RSNRA_AUTH_BASE,
  RSNRA_CALLBACK_URI,
  RSNRA_OAUTH_CLIENT_ID,
  RSNRA_WEB_BASE,
  wrapWithDevProxy,
  type RsnraArtistDto,
  type RsnraConcertDto,
  type RsnraMapCtx,
  type RsnraProjectedTrackDto,
  type RsnraReleaseDto,
  type RsnraUserProfile,
} from './rsnra-types.js';
import type {
  MusicAlbum,
  MusicArtist,
  MusicCatalog,
  MusicConcert,
  MusicPlaylist,
  MusicTrack,
} from './types.js';

export {
  RSNRA_API_BASE,
  RSNRA_AUTH_API_BASE,
  RSNRA_AUTH_BASE,
  RSNRA_CALLBACK_URI,
  RSNRA_OAUTH_CLIENT_ID,
  RSNRA_WEB_BASE,
  type RsnraUserProfile,
};

/**
 * First-class `rsnra.link` REST v1 + `auth-api.rsnra.com/v1` client:
 * - Public catalog (no login wall): `/v1/artists`, `/v1/artists/:slug`, `/v1/releases/:idOrSlug`,
 *   `/v1/releases/tracks/latest`, `/v1/concerts/artist/:id`, `/v1/wave/next`, `/v1/playback/events`,
 *   `/v1/releases/tracks/:trackId/click`, `/v1/lyrics`
 * - Direct Email + Password sign-in (`auth-api.rsnra.com/v1/auth/login` -> `/v1/oauth/authorize`
 *   -> `api.rsnra.link/v1/auth/oauth/exchange`) and browser/QR sign-in.
 */
export class RsnraClient {
  readonly apiBase: string;
  readonly webBase: string;
  readonly authBase: string;
  readonly authApiBase: string;
  readonly sessionId: string;
  private token: string | null = null;
  private profile: RsnraUserProfile | null = null;
  private savedIds = new Set<number>();
  private readonly fetchFn: typeof fetch;
  private useProxy: boolean;

  constructor(
    options: {
      readonly apiBase?: string;
      readonly webBase?: string;
      readonly authBase?: string;
      readonly authApiBase?: string;
      readonly sessionId?: string;
      readonly token?: string | null;
      readonly useProxy?: boolean;
      readonly fetchFn?: typeof fetch;
    } = {},
  ) {
    this.apiBase = (options.apiBase ?? RSNRA_API_BASE).replace(/\/$/, '');
    this.webBase = (options.webBase ?? RSNRA_WEB_BASE).replace(/\/$/, '');
    this.authBase = (options.authBase ?? RSNRA_AUTH_BASE).replace(/\/$/, '');
    this.authApiBase = (options.authApiBase ?? RSNRA_AUTH_API_BASE).replace(/\/$/, '');
    this.sessionId = options.sessionId ?? `yuzu-${Math.random().toString(36).slice(2, 12)}`;
    this.token = options.token ?? null;
    this.fetchFn = options.fetchFn ?? fetch;
    this.useProxy = options.useProxy ?? (!options.fetchFn && isBrowserHttpOrigin());
  }

  get user(): RsnraUserProfile | null {
    return this.profile;
  }

  get signedIn(): boolean {
    return this.token !== null;
  }

  get accessToken(): string | null {
    return this.token;
  }

  private mapCtx(): RsnraMapCtx {
    return {
      webBase: this.webBase,
      savedIds: this.savedIds,
      resolveAsset: (raw) => this.resolveAsset(raw),
    };
  }

  private async request(url: string, init?: RequestInit): Promise<Response> {
    if (this.useProxy) {
      try {
        const res = await this.fetchFn(wrapWithDevProxy(url, true), init);
        const ct = res.headers.get('content-type') ?? '';
        if (res.status === 404 && !ct.includes('application/json')) {
          this.useProxy = false;
        } else {
          return res;
        }
      } catch {
        this.useProxy = false;
      }
    }
    return this.fetchFn(url, init);
  }

  resolveAsset(raw: string | null | undefined): string | undefined {
    const u = raw?.trim();
    if (!u) return undefined;
    if (u.startsWith('data:')) return u;
    const abs =
      u.startsWith('http://') || u.startsWith('https://')
        ? u
        : `${this.apiBase.replace(/\/(?:api\/)?v1$/, '')}${u.startsWith('/') ? u : `/${u}`}`;
    return wrapWithDevProxy(abs, this.useProxy);
  }

  authorizeUrl(redirectUri = RSNRA_CALLBACK_URI, state = ''): string {
    const qs = new URLSearchParams({
      client_id: RSNRA_OAUTH_CLIENT_ID,
      redirect_uri: redirectUri,
      ...(state ? { state } : {}),
      response_type: 'code',
    });
    return `${this.authBase}/oauth/authorize?${qs.toString()}`;
  }

  async loginWithPassword(email: string, password: string): Promise<RsnraUserProfile> {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) throw new Error('Enter your email and password.');
    const loginRes = await this.request(`${this.authApiBase}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail, password }),
    });
    if (!loginRes.ok) {
      const errBody = (await loginRes.json().catch(() => null)) as {
        readonly message?: string | readonly string[];
      } | null;
      const msg = Array.isArray(errBody?.message) ? errBody.message[0] : errBody?.message;
      throw new Error(msg || 'Invalid email or password.');
    }
    const loginData = (await loginRes.json()) as {
      readonly accessToken: string;
      readonly user: RsnraUserProfile;
    };
    const authzRes = await this.request(`${this.authApiBase}/oauth/authorize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginData.accessToken}`,
      },
      body: JSON.stringify({
        clientId: RSNRA_OAUTH_CLIENT_ID,
        redirectUri: RSNRA_CALLBACK_URI,
      }),
    });
    if (!authzRes.ok) {
      throw new Error(`Could not sign in to rsnra.link (${authzRes.status}).`);
    }
    const authzData = (await authzRes.json()) as { readonly code: string };
    return this.exchangeOAuthCode(authzData.code, RSNRA_CALLBACK_URI);
  }

  async exchangeOAuthCode(code: string, redirectUri: string): Promise<RsnraUserProfile> {
    const res = await this.request(`${this.apiBase}/auth/oauth/exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, redirectUri }),
    });
    if (!res.ok) throw new Error(`rsnra.link sign-in failed (${res.status})`);
    const body = (await res.json()) as {
      readonly ok: boolean;
      readonly data: { readonly accessToken: string; readonly user: RsnraUserProfile };
    };
    this.token = body.data.accessToken;
    this.profile = body.data.user;
    await this.refreshAccount().catch(() => undefined);
    return this.profile;
  }

  async refreshAccount(): Promise<RsnraUserProfile | null> {
    if (!this.token) return null;
    const headers = { Authorization: `Bearer ${this.token}` };
    const [meRes, libRes] = await Promise.all([
      this.request(`${this.apiBase}/users/me`, { headers }),
      this.request(`${this.apiBase}/users/library`, { headers }),
    ]);
    if (!meRes.ok) return null;
    const me = (await meRes.json()) as { readonly data?: RsnraUserProfile };
    if (me.data && typeof me.data === 'object' && 'email' in me.data) {
      this.profile = me.data;
    }
    if (libRes.ok) {
      const lib = (await libRes.json()) as { readonly data?: readonly number[] };
      if (Array.isArray(lib.data)) this.savedIds = new Set(lib.data);
    }
    return this.profile;
  }

  signOut(): void {
    this.token = null;
    this.profile = null;
    this.savedIds.clear();
  }

  async toggleSavedTrack(trackId: number): Promise<boolean> {
    if (!this.token) throw new Error('Sign in to rsnra.link to sync saved tracks.');
    const res = await this.request(`${this.apiBase}/users/library/${trackId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}` },
    });
    if (!res.ok) throw new Error(`rsnra.link library toggle failed (${res.status})`);
    const body = (await res.json()) as { readonly data: { readonly saved: boolean } };
    if (body.data.saved) this.savedIds.add(trackId);
    else this.savedIds.delete(trackId);
    return body.data.saved;
  }

  async loadCatalog(): Promise<MusicCatalog> {
    const [artistsRes, tracksRes] = await Promise.all([
      this.request(`${this.apiBase}/artists`),
      this.request(`${this.apiBase}/releases/tracks/latest?limit=48`),
    ]);
    if (!artistsRes.ok && !tracksRes.ok) {
      throw new Error(`rsnra.link API unreachable (${artistsRes.status}/${tracksRes.status})`);
    }
    const artistsJson = artistsRes.ok
      ? ((await artistsRes.json()) as { readonly data: readonly RsnraArtistDto[] }).data
      : [];
    const tracksJson = tracksRes.ok
      ? ((await tracksRes.json()) as { readonly data: readonly RsnraProjectedTrackDto[] }).data
      : [];

    const ctx = this.mapCtx();
    const artists = artistsJson
      .filter((a) => a.isPublic !== false)
      .map((a) => mapRsnraArtist(a, [], ctx));
    const tracks = tracksJson.map((t) => mapRsnraProjectedTrack(t, ctx));

    const albumMap = new Map<string, MusicAlbum>();
    for (const tr of tracks) {
      const aid = tr.albumId ?? `rsnra:release:${tr.rsnraReleaseId ?? tr.id}`;
      const existing = albumMap.get(aid);
      if (existing) {
        albumMap.set(aid, { ...existing, tracks: [...existing.tracks, tr] });
      } else {
        albumMap.set(aid, {
          id: aid,
          source: 'rsnra',
          sourceId: String(tr.rsnraReleaseId ?? tr.sourceId),
          title: tr.album,
          artist: tr.artist,
          ...(tr.artistSlug ? { artistSlug: tr.artistSlug } : {}),
          releaseType: 'release',
          ...(tr.artworkUrl ? { artworkUrl: tr.artworkUrl } : {}),
          genres: [],
          tracks: [tr],
          ...(tr.externalUrl ? { externalUrl: tr.externalUrl } : {}),
        });
      }
    }

    const playlists = await this.fetchMyPlaylists();
    return { tracks, albums: [...albumMap.values()], artists, playlists };
  }

  async loadArtist(slug: string): Promise<{
    readonly artist: MusicArtist;
    readonly albums: readonly MusicAlbum[];
    readonly tracks: readonly MusicTrack[];
  }> {
    const clean = slug.replace(/^rsnra:artist:/, '');
    const res = await this.request(`${this.apiBase}/artists/${encodeURIComponent(clean)}`);
    if (!res.ok) throw new Error(`Artist ${clean} not found (${res.status})`);
    const body = (await res.json()) as {
      readonly data: RsnraArtistDto & {
        readonly releases: {
          readonly albums: readonly RsnraReleaseDto[];
          readonly eps: readonly RsnraReleaseDto[];
          readonly singles: readonly RsnraReleaseDto[];
          readonly featuring: readonly RsnraReleaseDto[];
        };
      };
    };
    const raw = body.data;
    let concerts: readonly MusicConcert[] = [];
    try {
      const cRes = await this.request(`${this.apiBase}/concerts/artist/${raw.id}?upcoming=true`);
      if (cRes.ok) {
        const cJson = (await cRes.json()) as { readonly data: readonly RsnraConcertDto[] };
        concerts = cJson.data.map((c) => ({
          id: String(c.id),
          title: c.title,
          venueName: c.venueName,
          city: c.city,
          ...(c.country ? { country: c.country } : {}),
          startsAt: c.startsAt,
          ...(c.ticketUrl ? { ticketUrl: c.ticketUrl } : {}),
        }));
      }
    } catch {
      // Concerts are optional enrichment.
    }
    const ctx = this.mapCtx();
    const artist = mapRsnraArtist(raw, concerts, ctx);
    const allReleases = [
      ...(raw.releases?.albums ?? []),
      ...(raw.releases?.eps ?? []),
      ...(raw.releases?.singles ?? []),
      ...(raw.releases?.featuring ?? []),
    ];
    const albums: MusicAlbum[] = [];
    const tracks: MusicTrack[] = [];
    for (const rel of allReleases) {
      const mapped = mapRsnraRelease(rel, artist.name, raw.slug, raw.id, ctx);
      albums.push(mapped);
      tracks.push(...mapped.tracks);
    }
    return { artist, albums, tracks };
  }

  async loadAlbum(idOrSlug: string): Promise<MusicAlbum> {
    const clean = idOrSlug.replace(/^rsnra:release:/, '');
    const res = await this.request(`${this.apiBase}/releases/${encodeURIComponent(clean)}`);
    if (!res.ok) throw new Error(`Release ${clean} not found (${res.status})`);
    const body = (await res.json()) as { readonly data: RsnraReleaseDto };
    const rel = body.data;
    return mapRsnraRelease(
      rel,
      rel.artistName ?? 'Unknown Artist',
      rel.artistSlug ?? 'artist',
      rel.artistId,
      this.mapCtx(),
    );
  }

  async nextWaveTrack(
    lastTrackId?: number,
    lastOutcome?: 'completed' | 'skipped',
  ): Promise<MusicTrack | null> {
    const res = await this.request(`${this.apiBase}/wave/next`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: this.sessionId,
        ...(lastTrackId !== undefined ? { lastTrackId } : {}),
        ...(lastOutcome ? { lastOutcome } : {}),
      }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { readonly data: RsnraProjectedTrackDto | null };
    return body.data ? mapRsnraProjectedTrack(body.data, this.mapCtx()) : null;
  }

  async reportPlay(track: MusicTrack, listenedMs: number): Promise<void> {
    if (track.rsnraTrackId === undefined) return;
    await this.request(`${this.apiBase}/releases/tracks/${track.rsnraTrackId}/click`, {
      method: 'POST',
    }).catch(() => undefined);
    if (track.rsnraReleaseId !== undefined && track.rsnraArtistId !== undefined) {
      await this.request(`${this.apiBase}/playback/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: this.sessionId,
          trackId: track.rsnraTrackId,
          releaseId: track.rsnraReleaseId,
          artistId: track.rsnraArtistId,
          listenedMs,
          totalMs: track.durationMs,
          skipEvents: [],
          source: 'yuzuos-music',
        }),
      }).catch(() => undefined);
    }
  }

  private async fetchMyPlaylists(): Promise<readonly MusicPlaylist[]> {
    if (!this.token) return [];
    try {
      const res = await this.request(`${this.apiBase}/playlists/mine`, {
        headers: { Authorization: `Bearer ${this.token}` },
      });
      if (!res.ok) return [];
      const body = (await res.json()) as {
        readonly data: readonly {
          readonly id: number;
          readonly title: string;
          readonly description: string | null;
          readonly coverUrl: string | null;
          readonly previewCoverUrls: readonly string[];
          readonly trackCount: number;
        }[];
      };
      return body.data.map((p) => {
        const art = this.resolveAsset(p.coverUrl ?? p.previewCoverUrls[0]);
        return {
          id: `rsnra:pl:${p.id}`,
          source: 'rsnra',
          name: p.title,
          ...(p.description ? { description: p.description } : {}),
          ...(art ? { artworkUrl: art } : {}),
          tracks: [],
          trackCount: p.trackCount,
          editable: true,
        };
      });
    } catch {
      return [];
    }
  }
}
