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
import { VolumeIcon } from '@kgx/shell';
import { Box, Glass, KgxIcon, Pressable, Row, Slider, Stack, Text, WindowControls } from '@kgx/ui';
import type { ProgramWindow } from '../host.js';
import { CoverArt, formatMs, MiniSpectrum, QualityBadge, SourcePill } from './shared.js';
import type { MusicSession } from './session.js';
import type { MusicState } from './types.js';

/**
 * Sleek floating Liquid Glass artwork MiniPlayer widget:
 * displays vibrant artwork backdrop and reveals full transport controls, scrub bar, animated
 * VolumeIcon, Lyrics & Up Next toggles on hover.
 */
export function MusicMiniPlayer({
  window,
  session,
  state,
}: {
  readonly window: ProgramWindow;
  readonly session: MusicSession;
  readonly state: MusicState;
}): React.ReactElement {
  const [hovered, setHovered] = React.useState(false);
  const track = state.currentTrack;
  const pal = state.palette;
  const duration = Math.max(1, state.durationMs || track?.durationMs || 1);

  const bg = new GradientMaterial(
    [
      { offset: 0, color: rgba(pal.primary[0], pal.primary[1], pal.primary[2], 0.92) },
      { offset: 1, color: rgba(pal.secondary[0], pal.secondary[1], pal.secondary[2], 0.96) },
    ],
    150,
  );

  return (
    <Box
      dataKind="music-miniplayer"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={{
        layout: {
          position: 'relative',
          width: pct(100),
          height: pct(100),
          overflow: 'hidden',
        },
        material: bg,
      }}
    >
      <Stack
        justify="between"
        style={{ layout: { width: pct(100), height: pct(100), padding: insets(14) } }}
      >
        <Row align="center" justify="between">
          {window.controls ? <WindowControls {...window.controls} /> : <Box />}
          <Row align="center" gapPx={6}>
            <Pressable
              ariaLabel="Expand Music window"
              onActivate={() => session.toggleMiniPlayer()}
              style={{
                layout: { padding: insets(5, 9) },
                corners: corners(10, 'round'),
                material: new SolidMaterial(rgba(255, 255, 255, 0.16)),
                cursor: 'pointer',
              }}
            >
              <Text
                size={11}
                weight={600}
                style={{ typography: { color: rgba(255, 255, 255, 0.96) } }}
              >
                Full View
              </Text>
            </Pressable>
          </Row>
        </Row>

        <Stack align="center" gapPx={12}>
          <CoverArt
            url={track?.artworkUrl}
            seed={track ? `${track.artist}:${track.album}` : 'yuzuos-music'}
            size={180}
            radius={18}
          />
          <Stack align="center" gapPx={2}>
            <Text
              size={15}
              weight={700}
              style={{ typography: { color: rgba(255, 255, 255, 0.98), align: 'center' } }}
            >
              {track?.title ?? 'Not Playing'}
            </Text>
            <Text
              size={12}
              style={{ typography: { color: rgba(255, 255, 255, 0.76), align: 'center' } }}
            >
              {track?.artist ?? 'rsnra.link · YuzuOS Music'}
            </Text>
          </Stack>
          <Row align="center" gapPx={6}>
            {track && <SourcePill source={track.source} compact />}
            {track && <QualityBadge label={track.qualityBadge} />}
            <MiniSpectrum
              fft={state.fft}
              playing={state.playing}
              count={10}
              height={14}
              color={rgba(255, 255, 255, 0.9)}
            />
          </Row>
        </Stack>

        <Glass
          paddingPx={10}
          radiusPx={14}
          style={{ opacity: hovered || !state.playing ? 1 : 0.88 }}
        >
          <Stack gapPx={8}>
            <Row align="center" gapPx={6}>
              <Text size={10} tone="secondary">
                {formatMs(state.positionMs)}
              </Text>
              <Box style={{ layout: { flexGrow: 1 } }}>
                <Slider
                  aria-label="MiniPlayer position"
                  size="sm"
                  min={0}
                  max={duration}
                  value={Math.min(duration, state.positionMs)}
                  onChange={(v) => void session.seek(v)}
                  accentColor={rgba(250, 48, 92, 0.95)}
                />
              </Box>
              <Text size={10} tone="secondary">
                {formatMs(duration)}
              </Text>
            </Row>

            <Row align="center" justify="between">
              <Pressable
                ariaLabel="Toggle mute"
                onActivate={() => session.toggleMute()}
                style={{ cursor: 'pointer' }}
              >
                <VolumeIcon
                  level={state.muted ? 0 : Math.round(state.volume * 100)}
                  size={16}
                  color={colorToken('textPrimary')}
                />
              </Pressable>
              <Row align="center" gapPx={12}>
                <Pressable
                  ariaLabel="Previous"
                  onActivate={() => void session.previous()}
                  style={{ cursor: 'pointer' }}
                >
                  <KgxIcon name="chevron-left" size={20} color={colorToken('textPrimary')} />
                </Pressable>
                <Pressable
                  ariaLabel={state.playing ? 'Pause' : 'Play'}
                  onActivate={() => void session.togglePlayPause()}
                  style={{
                    layout: {
                      width: px(34),
                      height: px(34),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                    corners: corners(17, 'round'),
                    material: new SolidMaterial(rgba(250, 48, 92, 0.94)),
                    cursor: 'pointer',
                  }}
                >
                  <KgxIcon
                    name={state.playing ? 'pause' : 'play'}
                    size={16}
                    color={rgba(255, 255, 255, 0.98)}
                  />
                </Pressable>
                <Pressable
                  ariaLabel="Next"
                  onActivate={() => void session.next()}
                  style={{ cursor: 'pointer' }}
                >
                  <KgxIcon name="chevron-right" size={20} color={colorToken('textPrimary')} />
                </Pressable>
              </Row>
              <Pressable
                ariaLabel="Lyrics"
                onActivate={() => {
                  session.toggleMiniPlayer();
                  session.setLyricsMode('full');
                }}
                style={{ cursor: 'pointer' }}
              >
                <KgxIcon name="book-open" size={16} color={colorToken('textPrimary')} />
              </Pressable>
            </Row>
          </Stack>
        </Glass>
      </Stack>
    </Box>
  );
}
