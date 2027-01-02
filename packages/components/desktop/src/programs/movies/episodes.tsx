/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Card,
  Chip,
  Image,
  KgxIcon,
  Pressable,
  Row,
  SegmentedControl,
  Stack,
  Text,
} from '@kgx/ui';
import {
  CINEMA_CARD,
  CINEMA_HAIRLINE,
  CINEMA_INK,
  CINEMA_MUTED,
  CINEMA_SUBTLE,
  CinemaProgressBar,
} from './cards.js';
import {
  formatEpisodeAirDate,
  formatUpcomingBadge,
  isEpisodeUnreleased,
  parseIsoDate,
} from './schedule.js';
import type { MovieEpisode, MovieSeason } from './types.js';

function EpisodeTile({
  episode,
  unreleased,
  broken,
}: {
  readonly episode: MovieEpisode;
  readonly unreleased: boolean;
  readonly broken: boolean;
}): React.ReactElement {
  const showImage = Boolean(episode.thumbnail && !unreleased && !broken);
  return (
    <Box
      style={{
        layout: {
          width: px(108),
          height: px(62),
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        },
        corners: corners(10, 'round'),
        material: new SolidMaterial(
          unreleased ? rgba(255, 255, 255, 0.04) : rgba(255, 255, 255, 0.07),
        ),
        border: { width: 1, style: 'solid', color: rgba(255, 255, 255, unreleased ? 0.08 : 0.1) },
      }}
    >
      {showImage ? (
        <Image
          src={episode.thumbnail!}
          alt={episode.title}
          objectFit="cover"
          transitionMs={300}
          style={{ layout: { width: pct(100), height: pct(100) } }}
        />
      ) : (
        <Stack align="center" justify="center" gapPx={2}>
          {unreleased && <KgxIcon name="clock" size={12} color={CINEMA_SUBTLE} />}
          <Text
            size={12}
            weight={700}
            style={{ typography: { color: unreleased ? CINEMA_MUTED : CINEMA_INK } }}
          >
            {`E${episode.episode}`}
          </Text>
        </Stack>
      )}
    </Box>
  );
}

/**
 * Seasons & Episodes list: cleanly suppresses thumbnails for unreleased episodes (zero
 * `img: load failed` placeholders), probes released stills safely, and renders air dates /
 * countdown badges (`Airs Jan 11`, `In 10d`, `Dec 26`).
 */
export function EpisodesSection({
  seasons,
  activeSeason,
  hasSources,
  onSelectSeason,
  onActivateEpisode,
}: {
  readonly seasons: readonly MovieSeason[];
  readonly activeSeason: MovieSeason;
  readonly hasSources: boolean;
  readonly onSelectSeason: (season: number) => void;
  readonly onActivateEpisode: (ep: MovieEpisode) => void;
}): React.ReactElement {
  const [brokenIds, setBrokenIds] = React.useState<ReadonlySet<string>>(() => new Set());

  React.useEffect(() => {
    if (typeof fetch !== 'function') return undefined;
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    if (/happy-dom|jsdom/i.test(ua)) return undefined;

    let cancelled = false;
    const candidates = activeSeason.episodes
      .filter((ep) => ep.thumbnail && !isEpisodeUnreleased(ep.released))
      .slice(0, 18);
    if (candidates.length === 0) return undefined;

    void Promise.all(
      candidates.map(async (ep) => {
        try {
          const res = await fetch(ep.thumbnail!, { method: 'HEAD' });
          return res.ok ? null : ep.id;
        } catch {
          return ep.id;
        }
      }),
    ).then((results) => {
      if (cancelled) return;
      const bad = results.filter((id): id is string => id !== null);
      if (bad.length > 0) setBrokenIds(new Set(bad));
    });

    return () => {
      cancelled = true;
    };
  }, [activeSeason]);

  return (
    <Stack gapPx={12}>
      <Row align="center" justify="between" gapPx={12} wrap>
        <Text size={17} weight={700} style={{ typography: { color: CINEMA_INK } }}>
          Episodes
        </Text>
        <SegmentedControl<string>
          size="sm"
          aria-label="Season"
          value={String(activeSeason.season)}
          options={seasons.map((s) => ({ value: String(s.season), label: s.title }))}
          onValueChange={(val) => onSelectSeason(Number(val))}
        />
      </Row>

      <Stack gapPx={8}>
        {activeSeason.episodes.map((ep) => {
          const unreleased = isEpisodeUnreleased(ep.released);
          const isoDate = parseIsoDate(ep.released);
          const airDate = formatEpisodeAirDate(ep.released);
          const countdown = unreleased && isoDate ? formatUpcomingBadge(isoDate) : undefined;
          const isTba = /^tba$/i.test(ep.title.trim());

          return (
            <Pressable
              key={ep.id}
              ariaLabel={`S${ep.season}E${ep.episode} ${ep.title}`}
              onActivate={() => onActivateEpisode(ep)}
              style={{ layout: { width: pct(100) } }}
            >
              <Card
                variant="plain"
                style={{
                  layout: { width: pct(100), padding: insets(10, 14) },
                  opacity: unreleased ? 0.82 : 1,
                  material: new SolidMaterial(CINEMA_CARD),
                  border: { width: 1, style: 'solid', color: CINEMA_HAIRLINE },
                  states: {
                    hover: {
                      opacity: 1,
                      material: new SolidMaterial(rgba(255, 255, 255, 0.09)),
                    },
                  },
                }}
              >
                <Row
                  justify="between"
                  align="center"
                  gapPx={14}
                  style={{ layout: { width: pct(100) } }}
                >
                  <Row
                    align="center"
                    gapPx={14}
                    style={{ layout: { flexGrow: 1, minWidth: px(0) } }}
                  >
                    <EpisodeTile
                      episode={ep}
                      unreleased={unreleased}
                      broken={brokenIds.has(ep.id)}
                    />
                    <Stack gapPx={3} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                      <Row align="center" gapPx={8}>
                        <Text
                          size={13.5}
                          weight={600}
                          style={{ typography: { color: isTba ? CINEMA_MUTED : CINEMA_INK } }}
                        >
                          {`${ep.episode}. ${ep.title}`}
                        </Text>
                        {!unreleased &&
                          ep.progressRatio !== undefined &&
                          ep.progressRatio >= 0.92 && (
                            <KgxIcon name="check" size={13} color={CINEMA_INK} />
                          )}
                      </Row>
                      {ep.overview ? (
                        <Text
                          size={11.5}
                          style={{ typography: { color: CINEMA_MUTED, truncate: true } }}
                        >
                          {ep.overview}
                        </Text>
                      ) : airDate ? (
                        <Text size={11.5} style={{ typography: { color: CINEMA_SUBTLE } }}>
                          {unreleased ? `Airs ${airDate}` : `Aired ${airDate}`}
                        </Text>
                      ) : null}
                      {ep.progressRatio !== undefined &&
                        ep.progressRatio > 0.02 &&
                        ep.progressRatio < 0.92 && (
                          <CinemaProgressBar
                            ariaLabel="Episode progress"
                            value={ep.progressRatio}
                            height={3}
                            style={{ layout: { maxWidth: px(180) } }}
                          />
                        )}
                    </Stack>
                  </Row>

                  <Row align="center" gapPx={8} style={{ layout: { flexShrink: 0 } }}>
                    {countdown ? (
                      <Chip
                        size="sm"
                        variant="secondary"
                        style={{
                          material: new SolidMaterial(rgba(255, 255, 255, 0.08)),
                          border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.14) },
                        }}
                      >
                        {countdown}
                      </Chip>
                    ) : (
                      <>
                        {airDate && ep.overview && (
                          <Text size={11} style={{ typography: { color: CINEMA_SUBTLE } }}>
                            {airDate}
                          </Text>
                        )}
                        {ep.runtimeMin && hasSources && (
                          <Text size={11.5} style={{ typography: { color: CINEMA_MUTED } }}>
                            {`${ep.runtimeMin}m`}
                          </Text>
                        )}
                      </>
                    )}
                  </Row>
                </Row>
              </Card>
            </Pressable>
          );
        })}
      </Stack>
    </Stack>
  );
}
