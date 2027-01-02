/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Button, KgxIcon, Pressable, Row, Stack, Text } from '@kgx/ui';
import type { SemanticIconName } from '@kgx/ui';
import { CoverArt, QualityBadge, SourcePill, TrackRow } from './shared.js';
import type { MusicSession } from './session.js';
import type { MusicAlbum, MusicArtist, MusicState, MusicTrack } from './types.js';

export function IconLabel({
  icon,
  label,
}: {
  readonly icon: SemanticIconName;
  readonly label: string;
}): React.ReactElement {
  return (
    <Row align="center" gapPx={6}>
      <KgxIcon name={icon} size={14} />
      <Text size={12.5} weight={600}>
        {label}
      </Text>
    </Row>
  );
}

export function AlbumCard({
  album,
  onOpen,
  onPlay,
}: {
  readonly album: MusicAlbum;
  readonly onOpen: () => void;
  readonly onPlay: () => void;
}): React.ReactElement {
  return (
    <Box
      style={{
        layout: { width: px(168), padding: insets(8), flexShrink: 0 },
        corners: corners(14, 'superellipse', 1.3),
        material: new SolidMaterial(colorToken('textPrimary', 0.04)),
        border: { width: 1, style: 'solid', color: colorToken('textPrimary', 0.07) },
      }}
    >
      <Stack gapPx={8}>
        <Box style={{ layout: { position: 'relative' } }}>
          <Pressable
            ariaLabel={`Open album ${album.title}`}
            onActivate={onOpen}
            style={{ cursor: 'pointer' }}
          >
            <CoverArt
              url={album.artworkUrl}
              seed={`${album.artist}:${album.title}`}
              size={150}
              radius={10}
            />
          </Pressable>
          {album.tracks.length > 0 && (
            <Pressable
              ariaLabel={`Play ${album.title}`}
              onActivate={onPlay}
              style={{
                layout: {
                  position: 'absolute',
                  inset: { right: px(8), bottom: px(8) },
                  width: px(32),
                  height: px(32),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                corners: corners(16, 'round'),
                material: new SolidMaterial(rgba(250, 48, 92, 0.92)),
                cursor: 'pointer',
              }}
            >
              <KgxIcon name="play" size={14} color={rgba(255, 255, 255, 0.98)} />
            </Pressable>
          )}
        </Box>
        <Pressable
          ariaLabel={`Album details ${album.title}`}
          onActivate={onOpen}
          style={{ cursor: 'pointer' }}
        >
          <Stack gapPx={2}>
            <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
              {album.title}
            </Text>
            <Text size={11.5} tone="secondary" style={{ typography: { truncate: true } }}>
              {album.artist}
            </Text>
            <Row align="center" gapPx={5}>
              <SourcePill source={album.source} compact />
            </Row>
          </Stack>
        </Pressable>
      </Stack>
    </Box>
  );
}

export function ArtistCard({
  artist,
  onOpen,
}: {
  readonly artist: MusicArtist;
  readonly onOpen: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={`Open artist ${artist.name}`}
      onActivate={onOpen}
      style={{
        layout: { width: px(136), padding: insets(10), flexShrink: 0 },
        corners: corners(14, 'superellipse', 1.3),
        material: new SolidMaterial(colorToken('textPrimary', 0.035)),
        cursor: 'pointer',
      }}
    >
      <Stack align="center" gapPx={8}>
        <CoverArt url={artist.avatarUrl} seed={artist.name} size={108} circular />
        <Text size={12.5} weight={600} style={{ typography: { truncate: true, align: 'center' } }}>
          {artist.name}
        </Text>
        <SourcePill source={artist.source} compact />
      </Stack>
    </Pressable>
  );
}

export function TrackList({
  tracks,
  session,
  state,
  emptyText,
}: {
  readonly tracks: readonly MusicTrack[];
  readonly session: MusicSession;
  readonly state: MusicState;
  readonly emptyText: string;
}): React.ReactElement {
  if (tracks.length === 0) {
    return (
      <Box style={{ layout: { padding: insets(28, 12) } }}>
        <Text size={13} tone="secondary">
          {emptyText}
        </Text>
      </Box>
    );
  }
  return (
    <Stack gapPx={2}>
      {tracks.map((tr, i) => (
        <TrackRow
          key={tr.id}
          track={tr}
          index={i}
          list={tracks}
          active={state.currentTrack?.id === tr.id}
          playing={state.playing}
          session={session}
        />
      ))}
    </Stack>
  );
}

export function ArtistDetailView({
  session,
  state,
}: {
  readonly session: MusicSession;
  readonly state: MusicState;
}): React.ReactElement {
  const detail = state.selectedArtist;
  if (!detail) {
    return (
      <Text size={13} tone="secondary">
        Loading artist…
      </Text>
    );
  }
  const { artist, albums, tracks } = detail;
  return (
    <Stack gapPx={20}>
      <Row align="center" gapPx={20} wrap>
        <CoverArt url={artist.avatarUrl} seed={artist.name} size={132} circular />
        <Stack gapPx={6} style={{ layout: { flexGrow: 1, minWidth: px(220) } }}>
          <Row align="center" gapPx={8}>
            <SourcePill source={artist.source} />
            {artist.genres.slice(0, 3).map((g) => (
              <QualityBadge key={g} label={g} />
            ))}
          </Row>
          <Text size={28} weight={700}>
            {artist.name}
          </Text>
          {artist.bio && (
            <Text size={12.5} tone="secondary" style={{ typography: { lineHeight: 1.45 } }}>
              {artist.bio}
            </Text>
          )}
          <Row align="center" gapPx={8} wrap>
            {tracks[0] && (
              <Button variant="primary" onPress={() => void session.playTrack(tracks[0]!, tracks)}>
                <IconLabel icon="play" label="Play Top Tracks" />
              </Button>
            )}
            {artist.profileUrl && (
              <Button variant="secondary" onPress={() => session.openExternal(artist.profileUrl!)}>
                <IconLabel icon="external-link" label="Open rsnra.link Profile" />
              </Button>
            )}
            {artist.merchUrl && artist.merchUrl !== artist.profileUrl && (
              <Button variant="secondary" onPress={() => session.openExternal(artist.merchUrl!)}>
                <IconLabel icon="globe" label="Merch & Store" />
              </Button>
            )}
          </Row>
        </Stack>
      </Row>

      {artist.concerts.length > 0 && (
        <Stack gapPx={8}>
          <Text size={16} weight={700}>
            Upcoming Concerts
          </Text>
          <Row gapPx={10} wrap>
            {artist.concerts.slice(0, 6).map((c) => (
              <Box
                key={c.id}
                style={{
                  layout: { padding: insets(10, 12), width: px(240) },
                  corners: corners(12, 'round'),
                  material: new SolidMaterial(colorToken('textPrimary', 0.045)),
                }}
              >
                <Stack gapPx={3}>
                  <Text size={12.5} weight={600}>
                    {c.city} · {c.venueName}
                  </Text>
                  <Text size={11} tone="secondary">
                    {c.startsAt.slice(0, 10)}
                  </Text>
                  {c.ticketUrl && (
                    <Pressable
                      ariaLabel={`Tickets for ${c.title}`}
                      onActivate={() => session.openExternal(c.ticketUrl!)}
                      style={{ cursor: 'pointer' }}
                    >
                      <Text
                        size={11}
                        weight={600}
                        style={{ typography: { color: rgba(255, 86, 118, 1) } }}
                      >
                        Tickets →
                      </Text>
                    </Pressable>
                  )}
                </Stack>
              </Box>
            ))}
          </Row>
        </Stack>
      )}

      {albums.length > 0 && (
        <Stack gapPx={10}>
          <Text size={16} weight={700}>
            Releases
          </Text>
          <Row gapPx={12} wrap>
            {albums.map((alb) => (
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

      <Stack gapPx={8}>
        <Text size={16} weight={700}>
          Tracks
        </Text>
        <TrackList tracks={tracks} session={session} state={state} emptyText="No tracks listed." />
      </Stack>
    </Stack>
  );
}
