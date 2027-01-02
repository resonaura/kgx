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
  type ColorValue,
} from '@kgx/ir';
import { Box, Image, KgxIcon, Pressable, Row, Stack, Text } from '@kgx/ui';
import { paletteFromSeed } from './palette.js';
import type { MusicSession } from './session.js';
import type { MusicSourceId, MusicTrack } from './types.js';

export function formatMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function sourceLabel(source: MusicSourceId): string {
  switch (source) {
    case 'rsnra':
      return 'rsnra.link';
    case 'local':
      return 'Local';
    case 'spotify':
      return 'Spotify';
    case 'subsonic':
      return 'Subsonic';
    case 'jellyfin':
      return 'Jellyfin';
    case 'ytmusic':
      return 'YT Music';
    case 'soundcloud':
      return 'SoundCloud';
    case 'bandcamp':
      return 'Bandcamp';
    case 'radio':
      return 'Radio';
  }
}

export function sourceTint(source: MusicSourceId): ColorValue {
  switch (source) {
    case 'rsnra':
      return rgba(250, 48, 92, 0.92);
    case 'spotify':
      return rgba(30, 215, 96, 0.92);
    case 'local':
      return colorToken('info');
    case 'subsonic':
    case 'jellyfin':
      return rgba(130, 92, 246, 0.92);
    case 'ytmusic':
      return rgba(255, 68, 68, 0.92);
    case 'soundcloud':
      return rgba(255, 118, 32, 0.92);
    case 'bandcamp':
      return rgba(34, 166, 200, 0.92);
    case 'radio':
      return colorToken('warning');
  }
}

export function CoverArt({
  url,
  seed,
  size,
  radius = 10,
  circular = false,
}: {
  readonly url?: string | undefined;
  readonly seed: string;
  readonly size: number;
  readonly radius?: number;
  readonly circular?: boolean;
}): React.ReactElement {
  const [loaded, setLoaded] = React.useState(false);
  const pal = React.useMemo(() => paletteFromSeed(seed), [seed]);
  const r = circular ? size / 2 : radius;
  const bg = React.useMemo(
    () =>
      new GradientMaterial(
        [
          { offset: 0, color: rgba(pal.primary[0], pal.primary[1], pal.primary[2], 0.95) },
          { offset: 1, color: rgba(pal.secondary[0], pal.secondary[1], pal.secondary[2], 0.95) },
        ],
        140,
      ),
    [pal],
  );
  React.useEffect(() => {
    setLoaded(false);
  }, [url]);

  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          width: px(size),
          height: px(size),
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        },
        corners: corners(r, circular ? 'round' : 'superellipse', 1.4),
        material: bg,
        border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.16) },
      }}
    >
      {(!url || !loaded) && (
        <KgxIcon
          name="music"
          size={Math.max(14, Math.round(size * 0.38))}
          color={rgba(255, 255, 255, 0.85)}
        />
      )}
      {url && (
        <Image
          src={url}
          alt={seed}
          objectFit="cover"
          onLoad={(d) => d.width > 0 && setLoaded(true)}
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(0), left: px(0) },
              width: px(size),
              height: px(size),
            },
            corners: corners(r, circular ? 'round' : 'superellipse', 1.4),
            opacity: loaded ? 1 : 0,
          }}
        />
      )}
    </Box>
  );
}

export function SourcePill({
  source,
  compact = false,
}: {
  readonly source: MusicSourceId;
  readonly compact?: boolean;
}): React.ReactElement {
  return (
    <Box
      style={{
        layout: {
          padding: compact ? insets(1, 5) : insets(2, 7),
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
        },
        corners: corners(6, 'round'),
        material: new SolidMaterial(colorToken('textPrimary', 0.08)),
        border: { width: 1, style: 'solid', color: colorToken('textPrimary', 0.09) },
      }}
    >
      <Row align="center" gapPx={4}>
        <Box
          style={{
            layout: { width: px(5), height: px(5), flexShrink: 0 },
            corners: corners(3, 'round'),
            material: new SolidMaterial(sourceTint(source)),
          }}
        />
        <Text size={compact ? 9.5 : 10.5} weight={600} tone="secondary">
          {sourceLabel(source)}
        </Text>
      </Row>
    </Box>
  );
}

export function QualityBadge({
  label,
}: {
  readonly label?: string | undefined;
}): React.ReactElement | null {
  if (!label) return null;
  const lossless = /lossless|hi-res|flac|alac|pcm/i.test(label);
  return (
    <Box
      style={{
        layout: { padding: insets(1, 6), flexShrink: 0 },
        corners: corners(5, 'round'),
        material: new SolidMaterial(
          lossless ? rgba(250, 48, 92, 0.16) : colorToken('textPrimary', 0.08),
        ),
        border: {
          width: 1,
          style: 'solid',
          color: lossless ? rgba(250, 48, 92, 0.36) : colorToken('textPrimary', 0.1),
        },
      }}
    >
      <Text
        size={9.5}
        weight={700}
        style={{
          typography: {
            color: lossless ? rgba(255, 118, 146, 0.98) : colorToken('textSecondary'),
          },
        }}
      >
        {label}
      </Text>
    </Box>
  );
}

export function MiniSpectrum({
  fft,
  playing,
  count = 12,
  height = 18,
  color = rgba(255, 86, 118, 0.92),
}: {
  readonly fft: readonly number[];
  readonly playing: boolean;
  readonly count?: number;
  readonly height?: number;
  readonly color?: ColorValue;
}): React.ReactElement {
  return (
    <Row align="end" gapPx={2} style={{ layout: { height: px(height), flexShrink: 0 } }}>
      {Array.from({ length: count }, (_, idx) => {
        const raw = fft[Math.floor((idx * fft.length) / count)] ?? 0;
        const barH = playing ? Math.max(3, Math.round(raw * height)) : 3;
        return (
          <Box
            key={idx}
            style={{
              layout: { width: px(2.5), height: px(barH) },
              corners: corners(2, 'round'),
              material: new SolidMaterial(color),
            }}
          />
        );
      })}
    </Row>
  );
}

export function TrackRow({
  track,
  index,
  list,
  active,
  playing,
  session,
}: {
  readonly track: MusicTrack;
  readonly index: number;
  readonly list: readonly MusicTrack[];
  readonly active: boolean;
  readonly playing: boolean;
  readonly session: MusicSession;
}): React.ReactElement {
  const [hovered, setHovered] = React.useState(false);
  return (
    <Box
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={{
        layout: {
          width: pct(100),
          padding: insets(7, 12),
          display: 'flex',
          alignItems: 'center',
        },
        corners: corners(10, 'superellipse', 1.2),
        material: new SolidMaterial(
          active
            ? rgba(250, 48, 92, 0.14)
            : hovered
              ? colorToken('textPrimary', 0.055)
              : rgba(0, 0, 0, 0),
        ),
      }}
    >
      <Row align="center" gapPx={12} style={{ layout: { width: pct(100) } }}>
        <Pressable
          ariaLabel={`Play ${track.title} by ${track.artist}`}
          onActivate={() => void session.playTrack(track, list)}
          style={{ layout: { flexGrow: 1, minWidth: px(0) }, cursor: 'pointer' }}
        >
          <Row align="center" gapPx={12} style={{ layout: { width: pct(100) } }}>
            <Box
              style={{
                layout: { width: px(22), flexShrink: 0, display: 'flex', justifyContent: 'center' },
              }}
            >
              {active && playing ? (
                <KgxIcon name="volume-2" size={14} color={rgba(255, 76, 112, 1)} />
              ) : hovered ? (
                <KgxIcon name="play" size={13} color={colorToken('textPrimary')} />
              ) : (
                <Text size={12} tone="secondary">
                  {index + 1}
                </Text>
              )}
            </Box>
            <CoverArt
              url={track.artworkUrl}
              seed={`${track.artist}:${track.album}`}
              size={40}
              radius={7}
            />
            <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
              <Text
                size={13.5}
                weight={active ? 700 : 500}
                style={{
                  typography: {
                    truncate: true,
                    color: active ? rgba(255, 86, 118, 1) : colorToken('textPrimary'),
                  },
                }}
              >
                {track.title}
              </Text>
              <Text size={11.5} tone="secondary" style={{ typography: { truncate: true } }}>
                {track.artist}
                {track.album ? ` — ${track.album}` : ''}
              </Text>
            </Stack>
          </Row>
        </Pressable>
        <SourcePill source={track.source} compact />
        <QualityBadge label={track.qualityBadge} />
        <Row align="center" gapPx={4} style={{ layout: { flexShrink: 0 } }}>
          <Pressable
            ariaLabel={track.liked ? 'Unlike track' : 'Like track'}
            onActivate={() => void session.toggleLike(track)}
            style={{ layout: { padding: insets(5) }, cursor: 'pointer' }}
          >
            <KgxIcon
              name="star"
              size={14}
              color={track.liked ? rgba(255, 76, 112, 1) : colorToken('textSecondary', 0.6)}
            />
          </Pressable>
          <Pressable
            ariaLabel="Play Next"
            onActivate={() => session.enqueueNext(track)}
            style={{ layout: { padding: insets(5) }, cursor: 'pointer' }}
          >
            <KgxIcon name="plus" size={14} color={colorToken('textSecondary', 0.75)} />
          </Pressable>
          {!track.downloaded && track.streamUrl && (
            <Pressable
              ariaLabel="Download for offline"
              onActivate={() => void session.downloadTrack(track)}
              style={{ layout: { padding: insets(5) }, cursor: 'pointer' }}
            >
              <KgxIcon name="download" size={13} color={colorToken('textSecondary', 0.7)} />
            </Pressable>
          )}
        </Row>
        <Text
          size={11.5}
          tone="secondary"
          style={{ layout: { width: px(40), flexShrink: 0 }, typography: { align: 'right' } }}
        >
          {track.durationMs > 0 ? formatMs(track.durationMs) : '—'}
        </Text>
      </Row>
    </Box>
  );
}
