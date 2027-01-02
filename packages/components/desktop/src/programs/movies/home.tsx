/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  corners,
  GradientMaterial,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
} from '@kgx/ir';
import { VolumeIcon } from '@kgx/shell';
import {
  Box,
  Button,
  Chip,
  Image,
  KgxIcon,
  KgxSpinner,
  Row,
  Stack,
  Text,
  ToggleButton,
  VideoSurface,
  WINDOW_HEADER_HEIGHT,
} from '@kgx/ui';
import {
  CINEMA_BG,
  CINEMA_INK,
  CINEMA_MUTED,
  CINEMA_PILL_INK,
  CINEMA_PRIMARY_BUTTON_STYLE,
  CINEMA_SURFACE,
  displayMovieSynopsis,
  displayMovieTitle,
  preferredArtworkUrl,
  ProviderBadge,
  RatingsStrip,
} from './cards.js';
import { CinemaRail } from './rail.js';
import { probePosterUrl } from './ratings.js';
import { formatNowPlayingBadge, formatShortReleaseDate } from './schedule.js';
import type { MoviesSession, MoviesState } from './session.js';
import { createBrowserVideoFrameSource } from './trailer-frames.js';
import type { CinemaLanguageCode, MovieItem } from './types.js';

const HERO_HEIGHT = 468;
const ROWS_TOP_OFFSET = HERO_HEIGHT + 12;
const LANDSCAPE_ROW_HEIGHT = 310;
const POSTER_ROW_HEIGHT = 410;
const ROW_GAP_PX = 32;
const OVERSCAN_ABOVE_PX = 320;
const OVERSCAN_BELOW_PX = 480;

const HeroBanner = React.memo(function HeroBanner({
  hero,
  artworkLangs,
  preferExternalMetadata,
  canStream,
  startingPlayback,
  liked,
  disliked,
  offscreen,
  onPlay,
  onWatchTrailer,
  onOpenDetail,
  onToggleWatchlist,
  onRate,
}: {
  readonly hero: MovieItem;
  readonly artworkLangs: readonly CinemaLanguageCode[];
  readonly preferExternalMetadata: boolean;
  readonly canStream: boolean;
  readonly startingPlayback: boolean;
  readonly liked: boolean;
  readonly disliked: boolean;
  readonly offscreen: boolean;
  readonly onPlay: () => void;
  readonly onWatchTrailer: () => void;
  readonly onOpenDetail: () => void;
  readonly onToggleWatchlist: () => void;
  readonly onRate: (kind: 'like' | 'dislike') => void;
}): React.ReactElement {
  const [previewMuted, setPreviewMuted] = React.useState(true);
  const [logoOk, setLogoOk] = React.useState(false);
  const heroTitle = displayMovieTitle(hero, artworkLangs);
  const heroBackdrop = preferredArtworkUrl(hero, 'backdrop', preferExternalMetadata);
  const previewSrc = hero.previewVideoUrl ?? hero.trailerUrl;
  const hasTrailer = Boolean(previewSrc || hero.trailers?.length);
  const hasSources = canStream || hero.availableProviders.length > 0;
  const frameSource = React.useMemo(
    () => createBrowserVideoFrameSource(hero.previewVideoUrl, { loop: true, muted: true }),
    [hero.previewVideoUrl],
  );

  React.useEffect(() => {
    setLogoOk(false);
    if (!hero.logo) return undefined;
    let cancelled = false;
    void probePosterUrl(hero.logo).then((ok) => {
      if (!cancelled) setLogoOk(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [hero.logo]);

  return (
    <Box
      dataKind="cinema-hero"
      style={{
        layout: {
          position: 'relative',
          width: pct(100),
          height: px(HERO_HEIGHT),
          overflow: 'hidden',
          flexShrink: 0,
        },
        material: new SolidMaterial(CINEMA_SURFACE),
      }}
    >
      {/* Real backdrop image (unmounted while scrolled completely offscreen) */}
      {!offscreen && heroBackdrop && (
        <Box style={{ layout: { position: 'absolute', inset: insets(0) } }}>
          <Image
            src={heroBackdrop}
            alt={heroTitle}
            objectFit="cover"
            transitionMs={180}
            style={{ layout: { width: pct(100), height: pct(100) } }}
          />
        </Box>
      )}

      {/* Live muted ambient trailer preview (paused/unmounted while scrolled offscreen) */}
      {!offscreen && hasTrailer && previewSrc && (
        <Box style={{ layout: { position: 'absolute', inset: insets(0) } }}>
          <VideoSurface
            src={previewSrc}
            frameSource={frameSource}
            poster={hero.backdrop}
            autoPlay
            muted={previewMuted}
            loop
            playsInline
            controls={false}
            objectFit="cover"
            style={{ layout: { width: pct(100), height: pct(100) } }}
          />
        </Box>
      )}

      {/* Soft neutral dark readability scrim strictly over artwork/trailer */}
      <Box
        ariaHidden
        style={{
          layout: { position: 'absolute', inset: insets(0) },
          material: new GradientMaterial(
            [
              { offset: 0, color: rgba(7, 7, 10, 0.88) },
              { offset: 0.48, color: rgba(7, 7, 10, 0.44) },
              { offset: 1, color: rgba(7, 7, 10, 0.08) },
            ],
            90,
          ),
          pointerEvents: 'none',
        }}
      />

      {/* Seamless bottom fade merging full-bleed Hero straight into obsidian shelf canvas */}
      <Box
        ariaHidden
        style={{
          layout: { position: 'absolute', inset: insets(0) },
          material: new GradientMaterial(
            [
              { offset: 0, color: rgba(7, 7, 10, 0) },
              { offset: 0.56, color: rgba(7, 7, 10, 0.14) },
              { offset: 0.84, color: rgba(7, 7, 10, 0.78) },
              { offset: 1, color: CINEMA_BG },
            ],
            180,
          ),
          pointerEvents: 'none',
        }}
      />

      {/* Top-right single Liquid Glass mute/unmute control tucked cleanly under floating header */}
      {hasTrailer && previewSrc && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(WINDOW_HEADER_HEIGHT + 16), right: px(28) },
              zIndex: 4,
            },
          }}
        >
          <Button
            variant="glass"
            size="md"
            isIconOnly
            aria-label={previewMuted ? 'Unmute trailer preview' : 'Mute trailer preview'}
            onPress={() => setPreviewMuted((m) => !m)}
            style={{
              layout: {
                width: px(36),
                height: px(36),
                padding: insets(0),
                alignItems: 'center',
                justifyContent: 'center',
              },
              corners: corners(18, 'round'),
            }}
            icon={<VolumeIcon level={previewMuted ? 0 : 80} size={17} color={CINEMA_INK} />}
          />
        </Box>
      )}

      <Stack
        justify="end"
        gapPx={14}
        style={{
          layout: {
            position: 'relative',
            width: pct(100),
            minHeight: px(468),
            padding: insets(WINDOW_HEADER_HEIGHT + 24, 38, 42, 38),
            maxWidth: px(680),
            zIndex: 2,
          },
        }}
      >
        <Row align="center" gapPx={6} wrap>
          <Chip
            size="sm"
            variant="secondary"
            style={{
              material: new SolidMaterial(rgba(14, 14, 18, 0.72)),
              border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.14) },
            }}
          >
            <KgxIcon name="film" size={11} color={rgba(255, 255, 255, 0.85)} />
            {hero.matchReason ??
              (hero.theaterChain ? `In Theaters · ${hero.theaterChain}` : 'Featured Release')}
          </Chip>
          {hero.availableProviders.map((p) => (
            <ProviderBadge key={p} provider={p} />
          ))}
        </Row>

        {hero.logo && logoOk ? (
          <Box style={{ layout: { maxWidth: px(340), height: px(84) } }}>
            <Image
              src={hero.logo}
              alt={heroTitle}
              objectFit="contain"
              transitionMs={320}
              style={{ layout: { width: pct(100), height: pct(100) } }}
            />
          </Box>
        ) : (
          <Text size={40} weight={700} style={{ typography: { color: CINEMA_INK } }}>
            {heroTitle}
          </Text>
        )}

        <Row align="center" gapPx={10} wrap>
          <RatingsStrip
            rating={hero.rating}
            rottenTomatoes={hero.rottenTomatoes}
            metacritic={hero.metacritic}
          />
          <Text size={12.5} style={{ typography: { color: CINEMA_MUTED } }}>
            {[
              hero.releaseDate
                ? hero.isUpcoming
                  ? `Opens ${formatShortReleaseDate(hero.releaseDate)}`
                  : formatNowPlayingBadge(hero.releaseDate)
                : String(hero.year),
              hero.runtimeMin ? `${hero.runtimeMin} min` : undefined,
              hero.genres.join(' · '),
            ]
              .filter(Boolean)
              .join('  ·  ')}
          </Text>
        </Row>

        <Text size={13.5} style={{ typography: { color: rgba(236, 238, 245, 0.84) } }}>
          {displayMovieSynopsis(hero, artworkLangs)}
        </Text>

        <Row align="center" gapPx={8} wrap style={{ layout: { padding: insets(4, 0, 0, 0) } }}>
          {hasSources ? (
            <>
              <Button variant="secondary" size="md" style={CINEMA_PRIMARY_BUTTON_STYLE} onPress={onPlay}>
                <Row align="center" gapPx={6}>
                  {startingPlayback ? (
                    <KgxSpinner size={13} />
                  ) : (
                    <KgxIcon name="play" size={14} color={CINEMA_PILL_INK} />
                  )}
                  <Text
                    size={13}
                    weight={700}
                    style={{ typography: { color: CINEMA_PILL_INK } }}
                  >
                    {startingPlayback
                      ? 'Starting…'
                      : hero.progress && hero.progress.completionRatio > 0.03
                        ? 'Resume'
                        : 'Play'}
                  </Text>
                </Row>
              </Button>
              {hasTrailer && (
                <Button variant="secondary" size="md" onPress={onWatchTrailer}>
                  Watch Trailer
                </Button>
              )}
            </>
          ) : hasTrailer ? (
            <Button variant="secondary" size="md" style={CINEMA_PRIMARY_BUTTON_STYLE} onPress={onWatchTrailer}>
              <Row align="center" gapPx={6}>
                <KgxIcon name="play" size={14} color={CINEMA_PILL_INK} />
                <Text size={13} weight={700} style={{ typography: { color: CINEMA_PILL_INK } }}>
                  Watch Trailer
                </Text>
              </Row>
            </Button>
          ) : null}
          <Button variant="secondary" size="md" onPress={onToggleWatchlist}>
            <Row align="center" gapPx={6}>
              <KgxIcon name={hero.inWatchlist ? 'check' : 'plus'} size={14} />
              <Text size={12.5} weight={600}>
                {hero.inWatchlist ? 'In Watchlist' : 'Watchlist'}
              </Text>
            </Row>
          </Button>
          <Button variant="ghost" size="md" onPress={onOpenDetail}>
            Details
          </Button>
          <Row gapPx={6} align="center" style={{ layout: { flexShrink: 0 } }}>
            <ToggleButton
              isIconOnly
              size="sm"
              aria-label="Like title"
              isSelected={liked}
              onPress={() => onRate('like')}
            >
              <KgxIcon name="thumbs-up" size={14} />
            </ToggleButton>
            <ToggleButton
              isIconOnly
              size="sm"
              aria-label="Dislike title"
              isSelected={disliked}
              onPress={() => onRate('dislike')}
            >
              <KgxIcon name="thumbs-down" size={14} />
            </ToggleButton>
          </Row>
        </Row>
      </Stack>
    </Box>
  );
});

/** Watch Now / Home screen with vertically + horizontally virtualized shelves for 60 FPS scrolling. */
export function MoviesHomeView({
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
  const { home } = state;
  const openDetail = React.useCallback((it: MovieItem) => void session.openDetail(it), [session]);
  const handlePlayHero = React.useCallback(() => {
    if (home.hero) void session.startPlayback(home.hero);
  }, [home.hero, session]);
  const handleTrailerHero = React.useCallback(() => { if (home.hero) void session.openTrailer(home.hero); }, [home.hero, session]);
  const handleDetailHero = React.useCallback(() => { if (home.hero) void session.openDetail(home.hero); }, [home.hero, session]);
  const handleWatchlistHero = React.useCallback(() => { if (home.hero) void session.toggleWatchlist(home.hero.imdbId); }, [home.hero, session]);
  const handleRateHero = React.useCallback((k: 'like' | 'dislike') => { if (home.hero) void session.rateItem(home.hero.imdbId, k); }, [home.hero, session]);
  const canStream =
    state.accounts.lampaPlugins.some((p) => p.enabled) ||
    state.accounts.jellyfinConnected ||
    state.accounts.localFolders.length > 0;

  const laidOutRows = React.useMemo(() => {
    const specs: {
      readonly id: string; readonly title: string; readonly reason?: string;
      readonly items: readonly MovieItem[]; readonly variant: 'poster' | 'landscape';
      readonly top: number; readonly height: number;
    }[] = [];
    let cursor = 0;
    if (home.continueWatching.length > 0) {
      specs.push({
        id: 'continue-watching', title: 'Up Next · Continue Watching', reason: 'Synced across your connected sources',
        items: home.continueWatching, variant: 'landscape', top: cursor, height: LANDSCAPE_ROW_HEIGHT,
      });
      cursor += LANDSCAPE_ROW_HEIGHT + ROW_GAP_PX;
    }
    for (const row of home.rows) {
      if (row.items.length === 0) continue;
      specs.push({
        id: row.id, title: row.title, reason: row.reason,
        items: row.items, variant: 'poster', top: cursor, height: POSTER_ROW_HEIGHT,
      });
      cursor += POSTER_ROW_HEIGHT + ROW_GAP_PX;
    }
    return { specs, totalHeight: Math.max(0, cursor - ROW_GAP_PX) };
  }, [home.continueWatching, home.rows]);

  const rowsOffset = home.hero ? ROWS_TOP_OFFSET : 12;
  const viewTop = scrollTop - rowsOffset - OVERSCAN_ABOVE_PX;
  const viewBottom = scrollTop - rowsOffset + viewportHeight + OVERSCAN_BELOW_PX;
  const visibleRows = laidOutRows.specs.filter((r) => r.top + r.height >= viewTop && r.top <= viewBottom);
  const heroOffscreen = Boolean(home.hero && scrollTop > HERO_HEIGHT + 96);

  return (
    <Stack gapPx={0} style={{ layout: { width: pct(100), padding: insets(0) } }}>
      {home.hero && (
        <HeroBanner
          hero={home.hero} artworkLangs={state.preferences.artworkLangs}
          preferExternalMetadata={state.preferences.resolveMetadataExternally}
          canStream={canStream} startingPlayback={state.startingPlayback}
          liked={state.likedIds.includes(home.hero.imdbId)} disliked={state.dislikedIds.includes(home.hero.imdbId)}
          offscreen={heroOffscreen} onPlay={handlePlayHero} onWatchTrailer={handleTrailerHero}
          onOpenDetail={handleDetailHero} onToggleWatchlist={handleWatchlistHero} onRate={handleRateHero}
        />
      )}

      <Box style={{ layout: { width: pct(100), padding: insets(12, 28, 48, 28) } }}>
        <Box
          dataAttrs={{ 'data-total-rows': String(laidOutRows.specs.length), 'data-rendered-rows': String(visibleRows.length) }}
          style={{ layout: { position: 'relative', width: pct(100), height: px(laidOutRows.totalHeight), flexShrink: 0 } }}
        >
          {visibleRows.map((row) => (
            <Box
              key={row.id}
              style={{ layout: { position: 'absolute', inset: { top: px(row.top), left: px(0), right: px(0) }, height: px(row.height) } }}
            >
              <CinemaRail
                id={row.id} title={row.title} reason={row.reason} items={row.items} variant={row.variant}
                artworkLangs={state.preferences.artworkLangs}
                preferExternalMetadata={state.preferences.resolveMetadataExternally}
                onOpen={openDetail}
              />
            </Box>
          ))}
        </Box>
      </Box>
    </Stack>
  );
}
