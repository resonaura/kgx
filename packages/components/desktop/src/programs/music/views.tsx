/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
} from '@kgx/ir';
import { Box, Button, KgxIcon, Pressable, Row, ScrollView, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { CoverArt, sourceLabel, SourcePill } from './shared.js';
import type { MusicSession } from './session.js';
import type { MusicSourceId, MusicState } from './types.js';
import { AlbumCard, ArtistCard, ArtistDetailView, IconLabel, TrackList } from './views-detail.js';

const RADIO_GENRES = ['all', 'ambient', 'electronic', 'jazz', 'lofi', 'rock', 'classical'] as const;

function HomeView({
  session,
  state,
}: {
  readonly session: MusicSession;
  readonly state: MusicState;
}) {
  const t = useTranslation();
  const rsnraTracks = state.catalog.tracks.filter((tr) => tr.source === 'rsnra');
  const heroBg = new GradientMaterial(
    [
      { offset: 0, color: rgba(250, 48, 92, 0.28) },
      { offset: 0.55, color: rgba(114, 52, 224, 0.22) },
      { offset: 1, color: rgba(24, 98, 214, 0.16) },
    ],
    130,
  );
  return (
    <Stack gapPx={22}>
      <Box
        style={{
          layout: { width: pct(100), padding: insets(20, 22) },
          corners: corners(18, 'superellipse', 1.4),
          material: heroBg,
          border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.14) },
        }}
      >
        <Row align="center" justify="between" gapPx={18} wrap>
          <Stack gapPx={6} style={{ layout: { flexGrow: 1, minWidth: px(240) } }}>
            <Row align="center" gapPx={8}>
              <SourcePill source="rsnra" />
              <Text size={11.5} weight={600} tone="secondary">
                {state.rsnraLive
                  ? 'Connected · Default Streaming Catalog'
                  : 'Built-In Default Source'}
              </Text>
            </Row>
            <Text size={24} weight={700}>
              {t('musicHeroTitle')}
            </Text>
            <Text size={13} tone="secondary">
              {t('musicHeroSubtitle')}
            </Text>
          </Stack>
          <Row align="center" gapPx={10}>
            <Button variant="primary" onPress={() => void session.startMyWave()}>
              <IconLabel icon="sparkles" label={t('musicMyWave')} />
            </Button>
            {rsnraTracks[0] && (
              <Button
                variant="secondary"
                onPress={() => void session.playTrack(rsnraTracks[0]!, rsnraTracks)}
              >
                <IconLabel icon="play" label={t('musicPlayLatest')} />
              </Button>
            )}
          </Row>
        </Row>
      </Box>

      {state.catalog.albums.length > 0 && (
        <Stack gapPx={10}>
          <Text size={17} weight={700}>
            {t('musicFeaturedReleases')}
          </Text>
          <Row gapPx={12} wrap>
            {state.catalog.albums.slice(0, 8).map((alb) => (
              <AlbumCard
                key={alb.id}
                album={alb}
                onOpen={() => void session.openAlbum(alb.id)}
                onPlay={() => alb.tracks[0] && void session.playTrack(alb.tracks[0], alb.tracks)}
              />
            ))}
          </Row>
        </Stack>
      )}

      {state.catalog.artists.length > 0 && (
        <Stack gapPx={10}>
          <Text size={17} weight={700}>
            {t('musicFeaturedArtists')}
          </Text>
          <Row gapPx={12} wrap>
            {state.catalog.artists.slice(0, 8).map((art) => (
              <ArtistCard
                key={art.id}
                artist={art}
                onOpen={() => void session.openArtist(art.slug ?? art.id)}
              />
            ))}
          </Row>
        </Stack>
      )}

      <Stack gapPx={8}>
        <Text size={17} weight={700}>
          {t('musicLatestTracks')}
        </Text>
        <TrackList
          tracks={state.catalog.tracks.slice(0, 20)}
          session={session}
          state={state}
          emptyText={t('musicEmptyTracks')}
        />
      </Stack>
    </Stack>
  );
}

function RadioView({
  session,
  state,
}: {
  readonly session: MusicSession;
  readonly state: MusicState;
}) {
  const t = useTranslation();
  return (
    <Stack gapPx={18}>
      <Row align="center" justify="between" wrap gapPx={12}>
        <Stack gapPx={3}>
          <Text size={24} weight={700}>
            {t('musicRadio')}
          </Text>
          <Text size={13} tone="secondary">
            Live global stations via Radio Browser + adaptive rsnra.link My Wave
          </Text>
        </Stack>
        <Button variant="primary" onPress={() => void session.startMyWave()}>
          <IconLabel icon="sparkles" label={t('musicMyWave')} />
        </Button>
      </Row>

      <Row gapPx={8} wrap>
        {RADIO_GENRES.map((tag) => {
          const active = (state.radioTag || 'all') === tag;
          return (
            <Pressable
              key={tag}
              ariaLabel={`Filter radio ${tag}`}
              onActivate={() => void session.loadRadio(tag === 'all' ? '' : tag)}
              style={{
                layout: { padding: insets(5, 12) },
                corners: corners(14, 'round'),
                material: new SolidMaterial(
                  active ? rgba(250, 48, 92, 0.22) : colorToken('textPrimary', 0.06),
                ),
                cursor: 'pointer',
              }}
            >
              <Text size={12} weight={active ? 700 : 500}>
                {tag === 'all' ? 'Top Stations' : tag[0]!.toUpperCase() + tag.slice(1)}
              </Text>
            </Pressable>
          );
        })}
      </Row>

      <Row gapPx={12} wrap>
        {state.radioStations.map((st) => (
          <Pressable
            key={st.id}
            ariaLabel={`Play radio ${st.name}`}
            onActivate={() => void session.playRadioStation(st)}
            style={{
              layout: { width: px(252), padding: insets(12), flexShrink: 0 },
              corners: corners(14, 'superellipse', 1.3),
              material: new SolidMaterial(
                state.currentTrack?.id === st.id
                  ? rgba(250, 48, 92, 0.16)
                  : colorToken('textPrimary', 0.045),
              ),
              border: { width: 1, style: 'solid', color: colorToken('textPrimary', 0.08) },
              cursor: 'pointer',
            }}
          >
            <Row align="center" gapPx={10}>
              <CoverArt url={st.artworkUrl} seed={st.name} size={48} radius={10} />
              <Stack gapPx={2} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
                  {st.name}
                </Text>
                <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                  {st.country || 'Global'} · {st.codec} {st.bitrateKbps}k
                </Text>
                {st.tags.length > 0 && (
                  <Text size={10} tone="secondary" style={{ typography: { truncate: true } }}>
                    {st.tags.slice(0, 3).join(' · ')}
                  </Text>
                )}
              </Stack>
              <KgxIcon name="play" size={14} color={rgba(255, 86, 118, 0.95)} />
            </Row>
          </Pressable>
        ))}
      </Row>
    </Stack>
  );
}

/** Main Music stage router for Home, Browse, Radio, Library, Sources, Playlists, Artist/Album, Search. */
export function MusicMainStage({
  session,
  state,
}: {
  readonly session: MusicSession;
  readonly state: MusicState;
}): React.ReactElement {
  const t = useTranslation();
  const { section } = state;

  let content: React.ReactElement;
  if (section === 'home') {
    content = <HomeView session={session} state={state} />;
  } else if (section === 'radio') {
    content = <RadioView session={session} state={state} />;
  } else if (section.startsWith('artist:')) {
    content = <ArtistDetailView session={session} state={state} />;
  } else if (section.startsWith('album:') && state.selectedAlbum) {
    const alb = state.selectedAlbum;
    content = (
      <Stack gapPx={18}>
        <Row align="center" gapPx={20}>
          <CoverArt
            url={alb.artworkUrl}
            seed={`${alb.artist}:${alb.title}`}
            size={160}
            radius={14}
          />
          <Stack gapPx={6}>
            <SourcePill source={alb.source} />
            <Text size={26} weight={700}>
              {alb.title}
            </Text>
            <Text size={14} tone="secondary">
              {alb.artist}
              {alb.releaseDate ? ` · ${alb.releaseDate.slice(0, 4)}` : ''}
            </Text>
            <Row gapPx={8}>
              {alb.tracks[0] && (
                <Button
                  variant="primary"
                  onPress={() => void session.playTrack(alb.tracks[0]!, alb.tracks)}
                >
                  <IconLabel icon="play" label="Play Album" />
                </Button>
              )}
              {alb.externalUrl && (
                <Button variant="secondary" onPress={() => session.openExternal(alb.externalUrl!)}>
                  <IconLabel icon="external-link" label="Open on rsnra.link" />
                </Button>
              )}
            </Row>
          </Stack>
        </Row>
        <TrackList tracks={alb.tracks} session={session} state={state} emptyText="No tracks." />
      </Stack>
    );
  } else if (section === 'search') {
    const res = state.searchResults;
    content = (
      <Stack gapPx={16}>
        <Text size={22} weight={700}>
          Search: “{state.searchQuery}”
        </Text>
        {state.searching ? (
          <Text size={13} tone="secondary">
            Searching across all connected sources…
          </Text>
        ) : (
          <TrackList
            tracks={res.tracks}
            session={session}
            state={state}
            emptyText="No matches found across connected sources."
          />
        )}
      </Stack>
    );
  } else if (section === 'artists') {
    content = (
      <Stack gapPx={14}>
        <Text size={22} weight={700}>
          {t('musicArtists')}
        </Text>
        <Row gapPx={12} wrap>
          {state.catalog.artists.map((a) => (
            <ArtistCard
              key={a.id}
              artist={a}
              onOpen={() => void session.openArtist(a.slug ?? a.id)}
            />
          ))}
        </Row>
      </Stack>
    );
  } else if (section === 'albums' || section === 'browse') {
    content = (
      <Stack gapPx={16}>
        <Text size={22} weight={700}>
          {section === 'browse' ? t('musicBrowse') : t('musicAlbums')}
        </Text>
        <Row gapPx={12} wrap>
          {state.catalog.albums.map((alb) => (
            <AlbumCard
              key={alb.id}
              album={alb}
              onOpen={() => void session.openAlbum(alb.id)}
              onPlay={() => alb.tracks[0] && void session.playTrack(alb.tracks[0], alb.tracks)}
            />
          ))}
        </Row>
      </Stack>
    );
  } else if (section.startsWith('playlist:')) {
    const pid = section.slice('playlist:'.length);
    const pl = state.catalog.playlists.find((p) => p.id === pid);
    content = (
      <Stack gapPx={16}>
        <Row align="center" justify="between">
          <Stack gapPx={3}>
            <Text size={24} weight={700}>
              {pl?.name ?? 'Playlist'}
            </Text>
            <Text size={12.5} tone="secondary">
              {pl?.description ?? `${pl?.trackCount ?? 0} tracks across sources`}
            </Text>
          </Stack>
          {pl?.tracks[0] && (
            <Button
              variant="primary"
              onPress={() => void session.playTrack(pl.tracks[0]!, pl.tracks)}
            >
              <IconLabel icon="play" label="Play Playlist" />
            </Button>
          )}
        </Row>
        <TrackList
          tracks={pl?.tracks ?? []}
          session={session}
          state={state}
          emptyText="This playlist is empty — add tracks from rsnra.link, Local FLAC, Spotify, or YouTube Music."
        />
      </Stack>
    );
  } else if (section.startsWith('source:')) {
    const src = section.slice('source:'.length) as MusicSourceId;
    const filtered = state.catalog.tracks.filter((tr) => tr.source === src);
    content = (
      <Stack gapPx={14}>
        <Row align="center" justify="between">
          <Row align="center" gapPx={10}>
            <Text size={22} weight={700}>
              {sourceLabel(src)}
            </Text>
            <SourcePill source={src} />
          </Row>
          <Button variant="secondary" onPress={() => session.setAccountsOpen(true)}>
            {t('musicAccounts')}
          </Button>
        </Row>
        <TrackList
          tracks={filtered}
          session={session}
          state={state}
          emptyText={`No cached tracks yet from ${sourceLabel(src)} — use Search or Accounts to browse.`}
        />
      </Stack>
    );
  } else {
    const tracks =
      section === 'downloaded'
        ? state.catalog.tracks.filter((tr) => tr.downloaded)
        : section === 'genres'
          ? [...state.catalog.tracks].sort((a, b) => (a.genre ?? '').localeCompare(b.genre ?? ''))
          : state.catalog.tracks;
    const heading =
      section === 'downloaded'
        ? t('musicDownloaded')
        : section === 'genres'
          ? t('musicGenres')
          : section === 'recent'
            ? t('musicRecentlyAdded')
            : t('musicSongs');
    content = (
      <Stack gapPx={14}>
        <Text size={22} weight={700}>
          {heading}
        </Text>
        <TrackList
          tracks={tracks}
          session={session}
          state={state}
          emptyText={t('musicEmptyTracks')}
        />
      </Stack>
    );
  }

  return (
    <ScrollView style={{ layout: { flexGrow: 1, minWidth: px(0), minHeight: px(0) } }}>
      <Box style={{ layout: { padding: insets(20, 24, 36, 24) } }}>{content}</Box>
    </ScrollView>
  );
}
