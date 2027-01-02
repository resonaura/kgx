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
} from '@kgx/ui';
import {
  CINEMA_HAIRLINE,
  CINEMA_INK,
  CINEMA_MUTED,
  CINEMA_PILL_INK,
  CINEMA_PRIMARY_BUTTON_STYLE,
  CINEMA_SURFACE,
  displayMovieSynopsis,
  displayMovieTitle,
  preferredArtworkUrl,
  PosterPlaceholder,
  RatingsStrip,
  useResolvedPoster,
} from './cards.js';
import { EpisodesSection } from './episodes.js';
import type { MoviesSession, MoviesState } from './session.js';
import { formatNowPlayingBadge, formatShortReleaseDate } from './schedule.js';
import { DownloadOptionsModal, groupSourcesForDisplay, SourceCard, TrailersRail } from './source-card.js';
import type { MovieItem } from './types.js';

/** Unified Cinema Detail Page with official trailers, cast, seasons, and connected sources. */
export function MovieDetailView({
  item,
  state,
  session,
}: {
  readonly item: MovieItem;
  readonly state: MoviesState;
  readonly session: MoviesSession;
}): React.ReactElement {
  const [downloadOpen, setDownloadOpen] = React.useState(false);
  const activeSeason =
    item.seasons?.find((s) => s.season === state.selectedSeason) ?? item.seasons?.[0];
  const liked = state.likedIds.includes(item.imdbId);
  const disliked = state.dislikedIds.includes(item.imdbId);
  const trailers = item.trailers ?? [];
  const hasTrailer = Boolean(trailers.length > 0 || item.trailerUrl || item.previewVideoUrl);
  const groupedSources = React.useMemo(
    () => groupSourcesForDisplay(state.detailSources),
    [state.detailSources],
  );
  const hasSources = groupedSources.length > 0;
  const canStream =
    hasSources ||
    state.detailLoadingSources ||
    item.availableProviders.length > 0 ||
    state.accounts.lampaPlugins.some((p) => p.enabled) ||
    state.accounts.jellyfinConnected ||
    state.accounts.localFolders.length > 0;
  const posterSrc = useResolvedPoster(
    preferredArtworkUrl(item, 'poster', state.preferences.resolveMetadataExternally),
    item.title,
    item.year,
  );
  const backdropSrc = useResolvedPoster(
    preferredArtworkUrl(item, 'backdrop', state.preferences.resolveMetadataExternally),
    item.title,
    item.year,
  );
  const region = state.home.region;
  const chainLabel =
    item.theaterChain ?? (region && !region.isGlobalFallback ? region.primaryChain : undefined);
  const showtimesHref =
    item.showtimesUrl ??
    (region ? `${region.showtimesBaseUrl}${encodeURIComponent(item.title)}` : undefined);

  return (
    <Stack
      gapPx={28}
      motion={{
        initial: { opacity: 0, y: 10 },
        animate: { opacity: 1, y: 0 },
        durationMs: 360,
        ease: [0.22, 1, 0.36, 1],
      }}
      style={{ layout: { width: pct(100), padding: insets(14, 28, 44, 28) } }}
    >
      <Row align="center" gapPx={10}>
        <Button variant="ghost" size="sm" onPress={session.closeDetail}>
          <Row align="center" gapPx={5}>
            <KgxIcon name="arrow-left" size={14} />
            <Text size={12.5} weight={600}>
              Back
            </Text>
          </Row>
        </Button>
      </Row>

      <Box
        style={{
          layout: {
            position: 'relative',
            width: pct(100),
            overflow: 'hidden',
            padding: insets(26),
          },
          corners: corners(24, 'superellipse', 1.4),
          material: new SolidMaterial(CINEMA_SURFACE),
          border: { width: 1, style: 'solid', color: CINEMA_HAIRLINE },
        }}
      >
        {backdropSrc && (
          <>
            <Box style={{ layout: { position: 'absolute', inset: insets(0) }, opacity: 0.42 }}>
              <Image
                src={backdropSrc}
                alt={item.title}
                objectFit="cover"
                transitionMs={360}
                style={{ layout: { width: pct(100), height: pct(100) } }}
              />
            </Box>
            <Box
              ariaHidden
              style={{
                layout: { position: 'absolute', inset: insets(0) },
                material: new GradientMaterial(
                  [
                    { offset: 0, color: rgba(7, 7, 10, 0.92) },
                    { offset: 0.65, color: rgba(7, 7, 10, 0.52) },
                    { offset: 1, color: rgba(7, 7, 10, 0.16) },
                  ],
                  90,
                ),
              }}
            />
          </>
        )}

        <Row gapPx={24} align="start" wrap style={{ layout: { position: 'relative' } }}>
          <Box
            style={{
              layout: { width: px(168), height: px(246), overflow: 'hidden', flexShrink: 0 },
              corners: corners(16, 'superellipse', 1.4),
              material: new SolidMaterial(rgba(22, 22, 26, 1)),
              border: { width: 1, style: 'solid', color: CINEMA_HAIRLINE },
            }}
          >
            {posterSrc ? (
              <Image
                src={posterSrc}
                alt={item.title}
                objectFit="cover"
                transitionMs={320}
                style={{ layout: { width: pct(100), height: pct(100) } }}
              />
            ) : (
              <PosterPlaceholder iconSize={38} />
            )}
          </Box>

          <Stack
            gapPx={12}
            style={{ layout: { flexGrow: 1, minWidth: px(260), maxWidth: px(680) } }}
          >
            <Row align="center" gapPx={8} wrap>
              {(item.matchReason || item.theaterChain) && (
                <Chip
                  size="sm"
                  variant="secondary"
                  style={{
                    material: new SolidMaterial(rgba(14, 14, 18, 0.72)),
                    border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.14) },
                  }}
                >
                  <KgxIcon
                    name={item.matchReason ? 'sparkles' : 'film'}
                    size={11}
                    color={rgba(255, 255, 255, 0.85)}
                  />
                  {item.matchReason ??
                    (item.isUpcoming
                      ? `Coming Soon · ${item.theaterChain}`
                      : `In Theaters · ${item.theaterChain}`)}
                </Chip>
              )}
              <RatingsStrip
                rating={item.rating}
                rottenTomatoes={item.rottenTomatoes}
                metacritic={item.metacritic}
              />
              <Text size={12} style={{ typography: { color: CINEMA_MUTED } }}>
                {[
                  item.releaseDate
                    ? item.isUpcoming
                      ? `Opens ${formatShortReleaseDate(item.releaseDate)}`
                      : formatNowPlayingBadge(item.releaseDate)
                    : String(item.year),
                  item.runtimeMin ? `${item.runtimeMin} min` : undefined,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </Row>

            <Text size={30} weight={700} style={{ typography: { color: CINEMA_INK } }}>
              {displayMovieTitle(item, state.preferences.artworkLangs)}
            </Text>
            {item.localizedTitle &&
              displayMovieTitle(item, state.preferences.artworkLangs) !== item.title && (
                <Text size={13} style={{ typography: { color: CINEMA_MUTED } }}>
                  {item.title}
                </Text>
              )}

            <Text size={13.5} style={{ typography: { color: rgba(232, 235, 242, 0.84) } }}>
              {displayMovieSynopsis(item, state.preferences.artworkLangs)}
            </Text>

            {item.genres.length > 0 && (
              <Row gapPx={6} wrap>
                {item.genres.map((g) => (
                  <Chip key={g} size="sm" variant="secondary">
                    {g}
                  </Chip>
                ))}
              </Row>
            )}

            <Row gapPx={8} wrap style={{ layout: { padding: insets(4, 0, 0, 0) } }}>
              {canStream ? (
                <>
                  <Button
                    variant="secondary"
                    size="md"
                    style={CINEMA_PRIMARY_BUTTON_STYLE}
                    onPress={() => void session.startPlayback(item)}
                  >
                    <Row align="center" gapPx={6}>
                      {state.startingPlayback || (!hasSources && state.detailLoadingSources) ? (
                        <KgxSpinner size={13} />
                      ) : (
                        <KgxIcon name="play" size={14} color={CINEMA_PILL_INK} />
                      )}
                      <Text
                        size={13}
                        weight={700}
                        style={{ typography: { color: CINEMA_PILL_INK } }}
                      >
                        {state.startingPlayback
                          ? 'Starting…'
                          : !hasSources && state.detailLoadingSources
                            ? 'Finding Streams…'
                            : item.progress && item.progress.completionRatio > 0.03
                              ? 'Resume'
                              : 'Play'}
                      </Text>
                    </Row>
                  </Button>
                  {hasTrailer && (
                    <Button
                      variant="secondary"
                      size="md"
                      onPress={() => void session.openTrailer(item)}
                    >
                      Watch Trailer
                    </Button>
                  )}
                </>
              ) : hasTrailer ? (
                <Button
                  variant="secondary"
                  size="md"
                  style={CINEMA_PRIMARY_BUTTON_STYLE}
                  onPress={() => void session.openTrailer(item)}
                >
                  <Row align="center" gapPx={6}>
                    <KgxIcon name="play" size={14} color={CINEMA_PILL_INK} />
                    <Text
                      size={13}
                      weight={700}
                      style={{ typography: { color: CINEMA_PILL_INK } }}
                    >
                      Watch Trailer
                    </Text>
                  </Row>
                </Button>
              ) : null}
              <Button
                variant="secondary"
                size="md"
                onPress={() => void session.toggleWatchlist(item.imdbId)}
              >
                {item.inWatchlist ? '✓ In Watchlist' : '+ Add to Watchlist'}
              </Button>
              {(() => {
                const dl = state.downloads.find((d) => d.imdbId === item.imdbId);
                const playable = state.detailSources.find((s) => s.url && /^https?:/i.test(s.url));
                const isLocalDone = dl?.status === 'completed' || Boolean(item.localPath);
                if (!isLocalDone && !dl && !playable && !hasSources) return null;
                return (
                  <Button
                    variant="secondary"
                    size="md"
                    onPress={() => {
                      if (dl && (dl.status === 'completed' || dl.status === 'downloading')) {
                        void session.removeDownload(dl.id);
                      } else {
                        setDownloadOpen(true);
                      }
                    }}
                  >
                    <Row align="center" gapPx={5}>
                      <KgxIcon name={isLocalDone ? 'check' : dl?.status === 'downloading' ? 'x' : 'download'} size={13} />
                      <Text size={12.5} weight={600}>
                        {isLocalDone
                          ? 'Downloaded'
                          : dl?.status === 'downloading'
                            ? `Downloading${dl.bytesDownloaded > 0 ? ` (${Math.round(dl.bytesDownloaded / 1048576)} MB)` : '…'}`
                            : 'Download'}
                      </Text>
                    </Row>
                  </Button>
                );
              })()}
              {chainLabel && showtimesHref && item.kind === 'movie' && (
                <Button
                  variant="ghost"
                  size="md"
                  onPress={() => {
                    if (typeof window !== 'undefined') {
                      window.open(showtimesHref, '_blank', 'noopener,noreferrer');
                    }
                  }}
                >
                  <Row align="center" gapPx={5}>
                    <KgxIcon name="external-link" size={13} />
                    <Text size={12.5} weight={600}>
                      {`Showtimes · ${chainLabel}`}
                    </Text>
                  </Row>
                </Button>
              )}
              <Row gapPx={6} align="center" style={{ layout: { flexShrink: 0 } }}>
                <ToggleButton
                  isIconOnly
                  size="sm"
                  aria-label="Like"
                  isSelected={liked}
                  onPress={() => void session.rateItem(item.imdbId, 'like')}
                >
                  <KgxIcon name="thumbs-up" size={14} />
                </ToggleButton>
                <ToggleButton
                  isIconOnly
                  size="sm"
                  aria-label="Dislike"
                  isSelected={disliked}
                  onPress={() => void session.rateItem(item.imdbId, 'dislike')}
                >
                  <KgxIcon name="thumbs-down" size={14} />
                </ToggleButton>
              </Row>
            </Row>
          </Stack>
        </Row>
      </Box>

      {/* Connected Sources (prominent right below the hero when live sources exist or resolving) */}
      {(state.detailLoadingSources || hasSources) && (
        <Stack gapPx={10}>
          <Row justify="between" align="center">
            <Text size={17} weight={700} style={{ typography: { color: CINEMA_INK } }}>
              Available On
            </Text>
            <Button variant="ghost" size="sm" onPress={() => session.setAccountsOpen(true)}>
              Manage Sources…
            </Button>
          </Row>
          {state.detailLoadingSources ? (
            <Row align="center" gapPx={8}>
              <KgxSpinner size={16} />
              <Text size={12.5} style={{ typography: { color: CINEMA_MUTED } }}>
                Checking connected sources…
              </Text>
            </Row>
          ) : (
            <Row gapPx={12} wrap>
              {groupedSources.map((entry) => (
                <SourceCard
                  key={entry.primary.id}
                  source={entry.primary}
                  grouped={entry}
                  onPlay={() => void session.startPlayback(item, { sourceId: entry.primary.id })}
                />
              ))}
            </Row>
          )}
        </Stack>
      )}

      <TrailersRail
        trailers={trailers}
        onPlay={(trailerId) => void session.openTrailer(item, trailerId)}
      />

      {/* Seasons & Episodes */}
      {item.seasons && item.seasons.length > 0 && activeSeason && (
        <EpisodesSection
          seasons={item.seasons}
          activeSeason={activeSeason}
          hasSources={canStream}
          onSelectSeason={session.selectSeason}
          onActivateEpisode={(ep) =>
            canStream
              ? void session.startPlayback(item, {
                  season: ep.season,
                  episode: ep.episode,
                  episodeTitle: ep.title,
                })
              : void session.openTrailer(item)
          }
        />
      )}

      {/* Cast & Crew */}
      {(item.cast.length > 0 || item.directors.length > 0) && (
        <Stack gapPx={8}>
          <Text size={16} weight={700} style={{ typography: { color: CINEMA_INK } }}>
            Cast & Crew
          </Text>
          <Row gapPx={6} wrap>
            {item.directors.map((d) => (
              <Chip key={`dir-${d}`} size="md" variant="secondary">
                {`${d} · Director`}
              </Chip>
            ))}
            {item.cast.map((actor) => (
              <Chip key={`cast-${actor}`} size="md" variant="soft">
                {actor}
              </Chip>
            ))}
          </Row>
        </Stack>
      )}
      <DownloadOptionsModal
        open={downloadOpen}
        item={item}
        sources={state.detailSources}
        preferredLangs={state.preferences.audioLangs}
        initialSeason={state.selectedSeason}
        onClose={() => setDownloadOpen(false)}
        onResolveSource={(server, s, e) =>
          session.resolveSourcesForOption
            ? session.resolveSourcesForOption(item, { preferredLampaSource: server }, s, e)
            : Promise.resolve([])
        }
        onConfirm={({ source, quality, voice, season, episode }) => {
          setDownloadOpen(false);
          void session.startDownload(item, source, season, episode, { quality, voice });
        }}
      />
    </Stack>
  );
}
