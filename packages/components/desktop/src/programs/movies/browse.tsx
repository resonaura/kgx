/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  Card,
  KgxSearchField,
  Row,
  SegmentedControl,
  Stack,
  Text,
  ToggleButton,
  virtualRange,
} from '@kgx/ui';
import { CINEMA_CARD, CINEMA_HAIRLINE, CINEMA_INK, CINEMA_MUTED, MovieCard } from './cards.js';
import type { MoviesSession, MoviesState } from './session.js';
import type { CinemaLanguageCode, MovieItem, MovieProviderTag } from './types.js';

const GENRES = [
  'All',
  'Sci-Fi',
  'Thriller',
  'Drama',
  'Comedy',
  'Adventure',
  'Mystery',
  'Animation',
];
const SOURCE_OPTIONS: readonly {
  readonly value: 'all' | MovieProviderTag;
  readonly label: string;
}[] = [
  { value: 'all', label: 'All Sources' },
  { value: 'local', label: 'Local' },
  { value: 'jellyfin', label: 'Jellyfin' },
  { value: 'lampa', label: 'Online' },
];

const GRID_CARD_W = 176;
const GRID_GAP_X = 16;
const GRID_ROW_H = 318;
const GRID_GAP_Y = 20;

/** Vertically virtualized poster grid for Library, Discover, and Search. */
const VirtualizedMovieGrid = React.memo(function VirtualizedMovieGrid({
  items,
  scrollTop = 0,
  viewportHeight = 820,
  topOffsetPx = 160,
  artworkLangs,
  preferExternalMetadata,
  onOpen,
}: {
  readonly items: readonly MovieItem[];
  readonly scrollTop?: number;
  readonly viewportHeight?: number;
  readonly topOffsetPx?: number;
  readonly artworkLangs: readonly CinemaLanguageCode[];
  readonly preferExternalMetadata: boolean;
  readonly onOpen: (item: MovieItem) => void;
}): React.ReactElement {
  const [gridWidth, setGridWidth] = React.useState(1120);
  const cols = Math.max(2, Math.floor((gridWidth + GRID_GAP_X) / (GRID_CARD_W + GRID_GAP_X)));
  const rowCount = Math.ceil(items.length / cols);
  const stride = GRID_ROW_H + GRID_GAP_Y;
  const [first, last] = virtualRange({
    count: rowCount,
    offset: Math.max(0, scrollTop - topOffsetPx),
    viewport: viewportHeight,
    stride,
    overscan: 2,
  });
  const totalHeight = Math.max(0, rowCount * stride - GRID_GAP_Y);

  return (
    <Box
      onLayout={({ width }) => {
        if (width > 0) {
          const next = Math.round(width / 32) * 32;
          setGridWidth((prev) => (prev === next ? prev : next));
        }
      }}
      dataAttrs={{
        'data-total-rows': String(rowCount),
        'data-rendered-rows': String(last >= first ? last - first + 1 : 0),
      }}
      style={{ layout: { position: 'relative', width: pct(100), height: px(totalHeight), flexShrink: 0 } }}
    >
      {last >= first &&
        Array.from({ length: last - first + 1 }, (_, i) => {
          const rowIdx = first + i;
          const rowItems = items.slice(rowIdx * cols, (rowIdx + 1) * cols);
          return (
            <Row
              key={`grid-row-${rowIdx}`}
              gapPx={GRID_GAP_X}
              style={{
                layout: {
                  position: 'absolute',
                  inset: { top: px(rowIdx * stride), left: px(0), right: px(0) },
                  height: px(GRID_ROW_H),
                },
              }}
            >
              {rowItems.map((item) => (
                <MovieCard
                  key={item.imdbId}
                  item={item}
                  artworkLangs={artworkLangs}
                  preferExternalMetadata={preferExternalMetadata}
                  onOpen={onOpen}
                />
              ))}
            </Row>
          );
        })}
    </Box>
  );
});

/** Library / Watchlist view — shows real bookmarked titles, downloads & connected sources. */
export function MoviesLibraryView({
  state,
  session,
  scrollTop = 0,
  viewportHeight = 820,
}: {
  readonly state: MoviesState;
  readonly session: MoviesSession;
  readonly scrollTop?: number;
  readonly viewportHeight?: number;
}): React.ReactElement {
  const { filter } = state;
  const openDetail = React.useCallback((it: MovieItem) => void session.openDetail(it), [session]);
  const hasConnectedSources =
    state.accounts.jellyfinConnected ||
    state.accounts.cubConnected ||
    state.accounts.localFolders.length > 0;
  const filtered = React.useMemo(
    () =>
      state.library.filter((it) => {
        if (filter.genre !== 'All' && !it.genres.includes(filter.genre)) return false;
        if (filter.source !== 'all' && !it.availableProviders.includes(filter.source)) return false;
        if (filter.fourKOnly && !it.is4k) return false;
        if (filter.unwatchedOnly && (it.progress?.completionRatio ?? 0) >= 0.9) return false;
        return true;
      }),
    [state.library, filter],
  );

  return (
    <Stack gapPx={22} style={{ layout: { width: pct(100), padding: insets(14, 28, 44, 28) } }}>
      <Stack gapPx={2}>
        <Text size={22} weight={700} style={{ typography: { color: CINEMA_INK } }}>
          {hasConnectedSources ? 'Library' : 'Watchlist'}
        </Text>
        <Text size={12} style={{ typography: { color: CINEMA_MUTED } }}>
          {hasConnectedSources
            ? `${filtered.length} titles across Local Files, Jellyfin, and Watchlist`
            : `${filtered.length} saved title${filtered.length === 1 ? '' : 's'} — bookmark movies or series from Watch Now, Discover, or Search`}
        </Text>
      </Stack>

      {hasConnectedSources && (
        <Row gapPx={10} wrap align="center">
          <SegmentedControl<'all' | MovieProviderTag>
            size="sm"
            aria-label="Filter by source"
            value={filter.source}
            options={SOURCE_OPTIONS}
            onValueChange={(source) => session.setFilter({ source })}
          />
          <ToggleButton
            size="sm"
            isSelected={filter.unwatchedOnly}
            onChange={(unwatchedOnly) => session.setFilter({ unwatchedOnly })}
          >
            Unwatched
          </ToggleButton>
          <ToggleButton
            size="sm"
            isSelected={filter.fourKOnly}
            onChange={(fourKOnly) => session.setFilter({ fourKOnly })}
          >
            4K UHD
          </ToggleButton>
        </Row>
      )}

      {state.library.length > 0 && (
        <Row gapPx={6} wrap>
          {GENRES.map((g) => (
            <ToggleButton
              key={g}
              size="sm"
              variant="ghost"
              isSelected={filter.genre === g}
              onPress={() => session.setFilter({ genre: g })}
            >
              {g}
            </ToggleButton>
          ))}
        </Row>
      )}

      {state.downloads.length > 0 && (
        <Stack gapPx={8}>
          <Text size={14} weight={700} style={{ typography: { color: CINEMA_INK } }}>
            Downloads
          </Text>
          {state.downloads.map((dl) => {
            const mb = (dl.bytesDownloaded / 1_048_576).toFixed(dl.bytesDownloaded >= 100_000_000 ? 0 : 1);
            const label =
              dl.status === 'completed'
                ? `${mb} MB · Offline Ready`
                : dl.status === 'downloading'
                  ? `Downloading · ${mb} MB`
                  : `Failed${dl.error ? `: ${dl.error}` : ''}`;
            return (
              <Card
                key={dl.id}
                variant="plain"
                style={{
                  layout: { width: pct(100), padding: insets(10, 14) },
                  material: new SolidMaterial(CINEMA_CARD),
                  border: { width: 1, style: 'solid', color: CINEMA_HAIRLINE },
                }}
              >
                <Row justify="between" align="center" gapPx={12}>
                  <Stack gapPx={2} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                    <Text size={13} weight={600} style={{ typography: { color: CINEMA_INK, truncate: true } }}>
                      {dl.season > 0 ? `${dl.title} · S${dl.season}E${dl.episode}` : dl.title}
                    </Text>
                    <Text size={11.5} style={{ typography: { color: CINEMA_MUTED } }}>
                      {`${dl.quality} · ${label}`}
                    </Text>
                  </Stack>
                  <Row gapPx={6} align="center">
                    <Button variant="ghost" size="sm" onPress={() => void session.removeDownload(dl.id)}>
                      {dl.status === 'downloading' ? 'Cancel' : 'Remove'}
                    </Button>
                  </Row>
                </Row>
              </Card>
            );
          })}
        </Stack>
      )}

      {filtered.length > 0 ? (
        <VirtualizedMovieGrid
          items={filtered}
          scrollTop={scrollTop}
          viewportHeight={viewportHeight}
          topOffsetPx={220 + state.downloads.length * 72}
          artworkLangs={state.preferences.artworkLangs}
          preferExternalMetadata={state.preferences.resolveMetadataExternally}
          onOpen={openDetail}
        />
      ) : (
        <Card
          variant="plain"
          style={{
            layout: { width: pct(100), padding: insets(28, 24) },
            material: new SolidMaterial(CINEMA_CARD),
            border: { width: 1, style: 'solid', color: CINEMA_HAIRLINE },
          }}
        >
          <Stack gapPx={4}>
            <Text size={14} weight={600} style={{ typography: { color: CINEMA_INK } }}>
              Your Watchlist is empty
            </Text>
            <Text size={12.5} style={{ typography: { color: rgba(240, 242, 248, 0.58) } }}>
              Save any movie or series from Watch Now, Discover, or Search to keep track of upcoming
              releases and trailers here.
            </Text>
          </Stack>
        </Card>
      )}
    </Stack>
  );
}

/** Keyless live Cinemeta/IMDb Discover catalog with native `ToggleButton` genre filters. */
export function MoviesDiscoverView({
  state,
  session,
  scrollTop = 0,
  viewportHeight = 820,
}: {
  readonly state: MoviesState;
  readonly session: MoviesSession;
  readonly scrollTop?: number;
  readonly viewportHeight?: number;
}): React.ReactElement {
  const openDetail = React.useCallback((it: MovieItem) => void session.openDetail(it), [session]);
  return (
    <Stack gapPx={22} style={{ layout: { width: pct(100), padding: insets(14, 28, 44, 28) } }}>
      <Stack gapPx={2}>
        <Text size={22} weight={700} style={{ typography: { color: CINEMA_INK } }}>
          Discover
        </Text>
        <Text size={12} style={{ typography: { color: CINEMA_MUTED } }}>
          Live trending films and series from IMDb / Cinemeta
        </Text>
      </Stack>

      <Row gapPx={6} wrap>
        {GENRES.map((g) => (
          <ToggleButton
            key={g}
            size="sm"
            variant="ghost"
            isSelected={state.discoverGenre === g}
            onPress={() => session.setDiscoverGenre(g)}
          >
            {g}
          </ToggleButton>
        ))}
      </Row>

      <VirtualizedMovieGrid
        items={state.discover}
        scrollTop={scrollTop}
        viewportHeight={viewportHeight}
        topOffsetPx={180}
        artworkLangs={state.preferences.artworkLangs}
        preferExternalMetadata={state.preferences.resolveMetadataExternally}
        onOpen={openDetail}
      />
    </Stack>
  );
}

/** Live unified IMDb/Cinemeta search using native `@kgx/ui` `KgxSearchField`. */
export function MoviesSearchView({
  state,
  session,
  scrollTop = 0,
  viewportHeight = 820,
}: {
  readonly state: MoviesState;
  readonly session: MoviesSession;
  readonly scrollTop?: number;
  readonly viewportHeight?: number;
}): React.ReactElement {
  const openDetail = React.useCallback((it: MovieItem) => void session.openDetail(it), [session]);
  const trimmed = state.searchQuery.trim();
  const display = trimmed ? state.searchResults : state.home.items.slice(0, 24);

  return (
    <Stack gapPx={22} style={{ layout: { width: pct(100), padding: insets(14, 28, 44, 28) } }}>
      <Box style={{ layout: { maxWidth: px(520), width: pct(100) } }}>
        <KgxSearchField
          placeholder="Search IMDb movies, series, directors, actors…"
          value={state.searchQuery}
          fullWidth
          onValueChange={session.setSearchQuery}
        />
      </Box>

      <Text size={13} weight={600} style={{ typography: { color: CINEMA_MUTED } }}>
        {trimmed ? `${display.length} results for "${trimmed}"` : 'Trending on IMDb'}
      </Text>

      <VirtualizedMovieGrid
        items={display}
        scrollTop={scrollTop}
        viewportHeight={viewportHeight}
        topOffsetPx={160}
        artworkLangs={state.preferences.artworkLangs}
        preferExternalMetadata={state.preferences.resolveMetadataExternally}
        onOpen={openDetail}
      />
    </Stack>
  );
}
