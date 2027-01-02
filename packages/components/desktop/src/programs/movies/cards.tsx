/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  type UiStyleSpec,
} from '@kgx/ir';
import { Box, Chip, Image, KgxIcon, Pressable, Progress, Row, Stack, Text } from '@kgx/ui';
import { probePosterUrl, resolveFallbackPoster } from './ratings.js';
import { formatNowPlayingBadge, formatShortReleaseDate, formatUpcomingBadge } from './schedule.js';
import type { CinemaLanguageCode, MovieItem } from './types.js';

export const CINEMA_BG = rgba(7, 7, 10, 1);
export const CINEMA_SURFACE = rgba(16, 16, 19, 1);
export const CINEMA_CARD = rgba(255, 255, 255, 0.055);
export const CINEMA_HAIRLINE = rgba(255, 255, 255, 0.11);
export const CINEMA_INK = rgba(248, 249, 252, 0.96);
export const CINEMA_MUTED = rgba(240, 242, 248, 0.58);
export const CINEMA_SUBTLE = rgba(240, 242, 248, 0.38);
export const CINEMA_PILL_BG = rgba(248, 249, 252, 0.94);
export const CINEMA_PILL_INK = rgba(10, 10, 14, 0.96);

export const CINEMA_PRIMARY_BUTTON_STYLE: UiStyleSpec = {
  material: new SolidMaterial(CINEMA_PILL_BG),
  border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.22) },
  states: {
    hover: { material: new SolidMaterial(rgba(255, 255, 255, 1)) },
  },
};

const HAS_CYRILLIC = /[\u0400-\u04FF]/;

/** Picks localized or original title according to the user's ordered language preferences. */
export function displayMovieTitle(
  item: MovieItem,
  langs: readonly CinemaLanguageCode[] = [],
): string {
  const first = langs[0];
  if (first === 'en') {
    if (!HAS_CYRILLIC.test(item.title)) return item.title;
    if (item.localizedTitle && !HAS_CYRILLIC.test(item.localizedTitle)) return item.localizedTitle;
    return item.title;
  }
  if (first === 'ru' || first === 'uk') {
    return item.localizedTitle?.trim() || item.title;
  }
  // Auto: prefer canonical Latin title when both exist; use localized when available for non-EN locales.
  if (HAS_CYRILLIC.test(item.title) && item.localizedTitle && !HAS_CYRILLIC.test(item.localizedTitle)) {
    return item.localizedTitle;
  }
  return item.title;
}

/** Keeps synopsis language aligned with the displayed title language. */
export function displayMovieSynopsis(
  item: MovieItem,
  langs: readonly CinemaLanguageCode[] = [],
): string {
  const syn = item.synopsis.trim();
  if (!syn) return '';
  const first = langs[0];
  if ((first === 'ru' || first === 'uk') || !HAS_CYRILLIC.test(syn)) return syn;
  // Hide stale Cyrillic overviews when the user expects English / Latin metadata.
  return '';
}

/** Offloads Jellyfin artwork to external CDN when enabled (default: on). */
export function preferredArtworkUrl(
  item: MovieItem,
  slot: 'poster' | 'backdrop',
  preferExternal = true,
): string | undefined {
  const current = slot === 'backdrop' ? (item.backdrop ?? item.poster) : (item.poster ?? item.backdrop);
  // Always keep already-cached local artwork (raw path or `file://`) so posters work offline.
  if (current && (current.startsWith('file://') || current.startsWith('/'))) return current;
  if (preferExternal && item.imdbId.startsWith('tt')) {
    const isJellyfinImg = Boolean(current && /\/Items\/[^/]+\/Images\//i.test(current));
    if (!current || isJellyfinImg) {
      return slot === 'backdrop'
        ? `https://live.metahub.space/background/large/${item.imdbId}/img`
        : `https://live.metahub.space/poster/medium/${item.imdbId}/img`;
    }
  }
  return current;
}

/** Neutral frosted-vibrancy progress bar with soft drop shadow underneath. */
export function CinemaProgressBar({
  value,
  height = 4,
  ariaLabel = 'Watch progress',
  style,
}: {
  readonly value: number;
  readonly height?: number;
  readonly ariaLabel?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          width: pct(100),
          height: px(height),
          overflow: 'hidden',
          ...(style?.layout ?? {}),
        },
        corners: corners(999, 'round'),
        material: new SolidMaterial(rgba(16, 16, 22, 0.72)),
        border: { width: 0.5, style: 'solid', color: rgba(255, 255, 255, 0.24) },
        shadows: [{ offsetX: 0, offsetY: 2, blurRadius: 8, color: rgba(0, 0, 0, 0.62) }],
      }}
    >
      <Progress
        aria-label={ariaLabel}
        value={clamped}
        max={1}
        style={{
          layout: { width: pct(100), height: pct(100) },
          material: new SolidMaterial(rgba(255, 255, 255, 0.14)),
        }}
      />
      <Box
        ariaHidden
        style={{
          layout: {
            position: 'absolute',
            inset: { top: px(0), left: px(0), bottom: px(0) },
            width: pct(Number((clamped * 100).toFixed(2))),
          },
          corners: corners(999, 'round'),
          material: new SolidMaterial(rgba(248, 249, 252, 0.94)),
          shadows: [{ offsetX: 0, offsetY: 1, blurRadius: 6, color: rgba(0, 0, 0, 0.45) }],
        }}
      />
    </Box>
  );
}

/** Clean multi-source critic & audience scores strip (IMDb, Rotten Tomatoes %, Metascore). */
export function RatingsStrip({
  rating,
  rottenTomatoes,
  metacritic,
  compact = false,
}: {
  readonly rating?: number;
  readonly rottenTomatoes?: number;
  readonly metacritic?: number;
  readonly compact?: boolean;
}): React.ReactElement | null {
  if (rating === undefined && rottenTomatoes === undefined && metacritic === undefined) {
    return null;
  }
  if (compact) {
    return (
      <Row align="center" gapPx={5}>
        {rating !== undefined && (
          <Row align="center" gapPx={3}>
            <KgxIcon name="star" size={10.5} color={rgba(255, 255, 255, 0.72)} />
            <Text size={11} style={{ typography: { color: CINEMA_MUTED } }}>
              {rating.toFixed(1)}
            </Text>
          </Row>
        )}
        {rottenTomatoes !== undefined && (
          <Text size={11} weight={600} style={{ typography: { color: CINEMA_MUTED } }}>
            {`RT ${rottenTomatoes}%`}
          </Text>
        )}
      </Row>
    );
  }
  return (
    <Row align="center" gapPx={10} wrap>
      {rating !== undefined && (
        <Row align="center" gapPx={4}>
          <KgxIcon name="star" size={13} color={rgba(255, 255, 255, 0.86)} />
          <Text size={12.5} weight={700} style={{ typography: { color: CINEMA_INK } }}>
            {`${rating.toFixed(1)} IMDb`}
          </Text>
        </Row>
      )}
      {rottenTomatoes !== undefined && (
        <Chip size="sm" variant="secondary">
          {`RT ${rottenTomatoes}%`}
        </Chip>
      )}
      {metacritic !== undefined && (
        <Chip size="sm" variant="secondary">
          {`MC ${metacritic}`}
        </Chip>
      )}
    </Row>
  );
}

export function ProviderBadge({ provider }: { readonly provider: string }): React.ReactElement {
  const label =
    provider === 'local'
      ? 'Local'
      : provider === 'jellyfin'
        ? 'Jellyfin'
        : provider === 'lampa'
          ? 'Online'
          : 'Stream';
  return (
    <Chip size="sm" variant="secondary">
      {label}
    </Chip>
  );
}

/** Clean native film-icon placeholder shown when no poster exists across any metadata source. */
export function PosterPlaceholder({
  iconSize = 36,
}: {
  readonly iconSize?: number;
}): React.ReactElement {
  return (
    <Stack
      align="center"
      justify="center"
      style={{ layout: { width: pct(100), height: pct(100) } }}
    >
      <KgxIcon name="film" size={iconSize} color={CINEMA_SUBTLE} />
    </Stack>
  );
}

/**
 * Resolves a valid CORS-accessible poster URL: probes Metahub HEAD once (cached),
 * falls back to Wikipedia pageimages / Apple iTunes, and returns `undefined` if none exist.
 */
export function useResolvedPoster(
  url: string | undefined,
  title: string,
  year?: number,
): string | undefined {
  const [resolved, setResolved] = React.useState<string | undefined>(url);

  React.useEffect(() => {
    setResolved(url);
    let cancelled = false;

    const run = async () => {
      if (url) {
        if (url.startsWith('file://') || url.startsWith('/') || url.startsWith('data:')) return;
        const ok = await probePosterUrl(url);
        if (ok || cancelled) return;
      }
      const alt = await resolveFallbackPoster(title, year);
      if (!cancelled) setResolved(alt);
    };
    void run();

    return () => {
      cancelled = true;
    };
  }, [url, title, year]);

  return resolved;
}

/**
 * Cinema poster or landscape card using native `@kgx/ui` `Image`, `Chip`, and `Progress`
 * primitives in a clean flat obsidian + neutral + accent aesthetic.
 */
export const MovieCard = React.memo(function MovieCard({
  item,
  variant = 'poster',
  artworkLangs = [],
  preferExternalMetadata = true,
  onOpen,
}: {
  readonly item: MovieItem;
  readonly variant?: 'poster' | 'landscape';
  readonly index?: number;
  readonly artworkLangs?: readonly CinemaLanguageCode[];
  readonly preferExternalMetadata?: boolean;
  readonly onOpen: (item: MovieItem) => void;
}): React.ReactElement {
  const isWide = variant === 'landscape';
  const width = isWide ? 284 : 176;
  const artHeight = isWide ? 160 : 260;
  const title = displayMovieTitle(item, artworkLangs);
  const rawImageSrc = preferredArtworkUrl(item, isWide ? 'backdrop' : 'poster', preferExternalMetadata);
  const imageSrc = useResolvedPoster(rawImageSrc, item.title, item.year);
  const ratio = item.progress?.completionRatio ?? 0;

  const upcomingBadge =
    item.isUpcoming && item.releaseDate ? formatUpcomingBadge(item.releaseDate) : undefined;
  const dateLabel =
    item.isUpcoming && item.releaseDate
      ? formatShortReleaseDate(item.releaseDate)
      : item.releaseDate && item.theaterChain
        ? formatNowPlayingBadge(item.releaseDate)
        : `${item.year}${item.progress?.season ? ` · S${item.progress.season}E${item.progress.episode}` : ''}`;

  return (
    <Box style={{ layout: { width: px(width), flexShrink: 0 } }}>
      <Pressable
        ariaLabel={title}
        onActivate={() => onOpen(item)}
        style={{
          layout: {
            width: pct(100),
            display: 'flex',
            direction: 'column',
          },
          corners: corners(18, 'superellipse', 1.4),
          transitionMs: 220,
          states: {
            hover: {
              transform: { translateY: -4, scale: 1.018 },
              shadows: [{ offsetX: 0, offsetY: 16, blurRadius: 36, color: rgba(0, 0, 0, 0.68) }],
            },
          },
        }}
      >
        <Stack gapPx={9} style={{ layout: { width: pct(100) } }}>
          <Box
            style={{
              layout: {
                position: 'relative',
                width: pct(100),
                height: px(artHeight),
                overflow: 'hidden',
              },
              corners: corners(18, 'superellipse', 1.4),
              material: new SolidMaterial(CINEMA_SURFACE),
              border: { width: 1, style: 'solid', color: CINEMA_HAIRLINE },
            }}
          >
            {imageSrc ? (
              <Image
                src={imageSrc}
                alt={title}
                objectFit="cover"
                transitionMs={140}
                style={{ layout: { width: pct(100), height: pct(100) } }}
              />
            ) : (
              <PosterPlaceholder iconSize={isWide ? 30 : 34} />
            )}

            {/* Top overlay chips — clean neutral styling, no cryptic match % badges */}
            <Row
              justify="between"
              align="center"
              style={{
                layout: {
                  position: 'absolute',
                  inset: { top: px(8), left: px(8), right: px(8) },
                },
              }}
            >
              {upcomingBadge ? (
                <Chip
                  size="sm"
                  variant="secondary"
                  style={{
                    material: new SolidMaterial(rgba(10, 10, 14, 0.84)),
                    border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.14) },
                  }}
                >
                  {upcomingBadge}
                </Chip>
              ) : (
                <Box />
              )}
              {item.is4k && (
                <Chip
                  size="sm"
                  variant="secondary"
                  style={{ material: new SolidMaterial(rgba(10, 10, 14, 0.82)) }}
                >
                  4K
                </Chip>
              )}
            </Row>

            {/* Neutral frosted-glass progress bar with shadow & vibrancy for Continue Watching */}
            {ratio > 0.02 && (
              <Box
                style={{
                  layout: {
                    position: 'absolute',
                    inset: { left: px(10), right: px(10), bottom: px(9) },
                  },
                }}
              >
                <CinemaProgressBar ariaLabel="Watch progress" value={ratio} height={4} />
              </Box>
            )}
          </Box>

          <Stack gapPx={3} style={{ layout: { padding: insets(0, 2) } }}>
            <Text
              size={13}
              weight={600}
              style={{ typography: { color: CINEMA_INK, truncate: true } }}
            >
              {title}
            </Text>
            <Row align="center" justify="between" gapPx={6}>
              <Row align="center" gapPx={5} style={{ layout: { minWidth: px(0) } }}>
                {!item.isUpcoming && (
                  <RatingsStrip rating={item.rating} rottenTomatoes={item.rottenTomatoes} compact />
                )}
                <Text
                  size={11}
                  style={{
                    typography: {
                      color: item.isUpcoming ? CINEMA_MUTED : CINEMA_SUBTLE,
                      truncate: true,
                    },
                  }}
                >
                  {dateLabel}
                </Text>
              </Row>
              <Row gapPx={3}>
                {item.availableProviders.slice(0, 2).map((p) => (
                  <ProviderBadge key={p} provider={p} />
                ))}
              </Row>
            </Row>
          </Stack>
        </Stack>
      </Pressable>
    </Box>
  );
});
