/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { BackdropMaterial, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, Slider, Stack, Text, useKgxUi } from '@kgx/ui';
import { VolumeIcon } from '../symbols.js';
import { MediaBarPopover } from './popovers.js';
import {
  formatMediaTime,
  type MediaChromeMode,
  type MediaPlayerCallbacks,
  type MediaPlayerState,
  type MediaPopoverKind,
} from './types.js';

const INK = rgba(250, 251, 255);
const MUTED = rgba(224, 232, 248, 0.78);
const SOLID_BAR = new SolidMaterial(rgba(22, 24, 30, 0.94));
const VIBRANCY_BAR = new BackdropMaterial(
  {
    blurRadius: 24,
    saturation: 1.4,
    vibrancy: 'regular',
    tintColor: rgba(18, 20, 26),
    tintOpacity: 0.68,
  },
  { fallbackColor: rgba(22, 24, 30, 0.94) },
);

const PAUSE_GLYPH = {
  width: 24,
  height: 24,
  body: '<path fill="currentColor" d="M5 3Q4 3 4 4v16q0 1 1 1h4q1 0 1-1V4q0-1-1-1ZM15 3q-1 0-1 1v16q0 1 1 1h4q1 0 1-1V4q0-1-1-1Z"/>',
};
const PLAY_GLYPH = {
  width: 24,
  height: 24,
  body: '<path fill="currentColor" d="M5 4.4Q5 1.5 7.6 3L21 10.5Q23.5 12 21 13.5L7.6 21Q5 22.5 5 19.6Z"/>',
};

function SkipGlyph({ forward = false }: { readonly forward?: boolean }): React.ReactElement {
  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          width: px(26),
          height: px(26),
          alignItems: 'center',
          justifyContent: 'center',
        },
      }}
    >
      <Box style={{ layout: { position: 'absolute', inset: insets(0) } }}>
        <KgxIcon
          size={26}
          color={INK}
          icon={{
            width: 28,
            height: 28,
            body: forward
              ? '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M20 7a10 10 0 1 1-7-2M18 1l4 6-7 1"/>'
              : '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M8 7a10 10 0 1 0 7-2M10 1 6 7l7 1"/>',
          }}
        />
      </Box>
      <Text
        size={9.5}
        weight={700}
        style={{ layout: { margin: insets(2, 0, 0, 0) }, typography: { color: INK } }}
      >
        10
      </Text>
    </Box>
  );
}

const SPEEDS = [0.5, 1, 1.5, 2] as const;

export interface MediaControlBarProps {
  readonly state: MediaPlayerState;
  readonly callbacks: MediaPlayerCallbacks;
  readonly mode?: MediaChromeMode;
  readonly width?: number;
  readonly visible?: boolean;
}

/**
 * Shared Liquid Glass / Vibrancy floating media control bar reused across `Movies`, `Viewer`
 * (`Preview`), `Photos`, and Component Studio. Embeds the live animated menubar `VolumeIcon`,
 * scrubbable timeline with buffered bar and chapter markers, ±10s skip feedback, and floating
 * popovers for Source/Server, Audio/Dub, Subtitles, and Playback Settings.
 */
export function MediaControlBar({
  state,
  callbacks,
  mode = 'cinema',
  width = 640,
  visible = true,
}: MediaControlBarProps): React.ReactElement {
  const { viewport } = useKgxUi();
  const [popover, setPopover] = React.useState<MediaPopoverKind>(null);
  const [skipPulse, setSkipPulse] = React.useState<'-10' | '+10' | null>(null);
  const compact = mode === 'compact' || width < 480;
  const barWidth = Math.min(
    mode === 'cinema' ? 760 : 584,
    Math.max(240, width - (compact ? 14 : 36)),
  );
  const { duration, time, playing, rate, muted, volume } = state;
  const volumeLevel = muted ? 0 : Math.round(Math.min(1, Math.max(0, volume)) * 100);
  const bufferedPct =
    duration > 0 && state.bufferedSec !== undefined
      ? Math.min(100, Math.max(0, (state.bufferedSec / duration) * 100))
      : 0;

  const jump = (delta: number): void => {
    callbacks.onSeek(Math.max(0, Math.min(duration, time + delta)));
    setSkipPulse(delta < 0 ? '-10' : '+10');
    setTimeout(() => setSkipPulse(null), 420);
  };

  const togglePopover = (kind: Exclude<MediaPopoverKind, null>): void =>
    setPopover((cur) => (cur === kind ? null : kind));

  const pillBtn = (active = false) => ({
    layout: {
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      height: px(30),
      minWidth: px(30),
      padding: insets(0, 7),
    },
    corners: corners(15, 'round'),
    material: new SolidMaterial(active ? rgba(255, 255, 255, 0.22) : rgba(255, 255, 255, 0)),
    states: { hover: { material: new SolidMaterial(rgba(255, 255, 255, 0.14)) } },
  });

  const activeSource = state.sources?.find((s) => s.id === state.activeSourceId);
  const hasCinemaPopovers =
    mode === 'cinema' ||
    Boolean(state.sources?.length) ||
    Boolean(state.audioTracks?.length) ||
    Boolean(state.subtitleTracks?.length);

  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), right: px(0), bottom: px(10) },
          zIndex: 25,
        },
        opacity: visible || popover !== null ? 1 : 0,
        pointerEvents: 'none',
      }}
    >
      <MediaBarPopover
        open={popover}
        state={state}
        callbacks={callbacks}
        onClose={() => setPopover(null)}
      />

      {skipPulse && (
        <Row justify="center" style={{ layout: { padding: insets(0, 0, 8, 0) } }}>
          <Box
            style={{
              layout: { padding: insets(4, 12) },
              corners: corners(12, 'round'),
              material: new SolidMaterial(rgba(12, 16, 24, 0.82)),
              border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.16) },
            }}
          >
            <Text size={11.5} weight={700} style={{ typography: { color: INK } }}>
              {`${skipPulse}s`}
            </Text>
          </Box>
        </Row>
      )}

      <Row justify="center" style={{ layout: { width: pct(100) } }}>
        <Stack
          dataKind="unified-media-controls"
          gapPx={4}
          align="stretch"
          style={{
            layout: {
              width: px(barWidth),
              padding: insets(8, compact ? 10 : 16, 9, compact ? 10 : 16),
            },
            corners: corners(24, 'superellipse', 1.4),
            material:
              viewport.reducedTransparency || (!visible && popover === null)
                ? SOLID_BAR
                : VIBRANCY_BAR,
            border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.22) },
            shadows: [{ offsetX: 0, offsetY: 8, blurRadius: 28, color: rgba(0, 0, 0, 0.42) }],
            pointerEvents: visible || popover !== null ? 'auto' : 'none',
          }}
        >
          {/* Main transport row */}
          <Row align="center" justify="between" gapPx={6} style={{ layout: { width: pct(100) } }}>
            {/* Left: Animated Volume Pill + Speed/Repeat */}
            <Row align="center" gapPx={4}>
              <Pressable
                dataKind="media-mute"
                ariaLabel={muted ? 'Unmute' : 'Mute'}
                onActivate={callbacks.onMuteToggle}
                style={pillBtn()}
              >
                <VolumeIcon level={volumeLevel} size={17} color={INK} />
              </Pressable>
              {!compact && (
                <Box style={{ layout: { width: px(74) } }}>
                  <Slider
                    aria-label="Volume"
                    min={0}
                    max={1}
                    step={0.01}
                    value={muted ? 0 : volume}
                    onChange={callbacks.onVolumeChange}
                  />
                </Box>
              )}
              {mode === 'compact' && (
                <Pressable
                  ariaLabel="Playback speed"
                  onActivate={() =>
                    callbacks.onRateChange(
                      SPEEDS[
                        (SPEEDS.indexOf(rate as (typeof SPEEDS)[number]) + 1) % SPEEDS.length
                      ] ?? 1,
                    )
                  }
                  style={pillBtn()}
                >
                  <Text size={11.5} weight={600} style={{ typography: { color: INK } }}>
                    {rate}×
                  </Text>
                </Pressable>
              )}
              {mode === 'compact' && callbacks.onLoopToggle && !compact && (
                <Pressable
                  ariaLabel="Repeat"
                  ariaPressed={Boolean(state.loop)}
                  onActivate={callbacks.onLoopToggle}
                  style={pillBtn(Boolean(state.loop))}
                >
                  <KgxIcon
                    name="refresh"
                    size={14}
                    color={state.loop ? rgba(118, 189, 255) : MUTED}
                  />
                </Pressable>
              )}
            </Row>

            {/* Center: -10s / Play-Pause / +10s */}
            <Row align="center" gapPx={8}>
              {width >= 270 && (
                <Pressable
                  ariaLabel="Back 10 seconds"
                  onActivate={() => jump(-10)}
                  style={pillBtn()}
                >
                  <SkipGlyph />
                </Pressable>
              )}
              <Pressable
                dataKind="video-play"
                ariaLabel={playing ? 'Pause' : 'Play'}
                onActivate={callbacks.onPlayPause}
                style={{
                  layout: {
                    width: px(38),
                    height: px(38),
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                  corners: corners(19, 'round'),
                  states: { hover: { material: new SolidMaterial(rgba(255, 255, 255, 0.16)) } },
                }}
              >
                <KgxIcon icon={playing ? PAUSE_GLYPH : PLAY_GLYPH} size={24} color={INK} />
              </Pressable>
              {width >= 270 && (
                <Pressable
                  ariaLabel="Forward 10 seconds"
                  onActivate={() => jump(10)}
                  style={pillBtn()}
                >
                  <SkipGlyph forward />
                </Pressable>
              )}
            </Row>

            {/* Right: Sources / Audio Dub / Subtitles / Settings */}
            <Row align="center" gapPx={3} justify="end">
              {hasCinemaPopovers && Boolean(state.sources?.length) && (
                <Pressable
                  ariaLabel="Switch Source or Quality"
                  ariaPressed={popover === 'sources'}
                  onActivate={() => togglePopover('sources')}
                  style={pillBtn(popover === 'sources')}
                >
                  <Row gapPx={4} align="center">
                    <KgxIcon name="layers" size={13.5} color={INK} />
                    {!compact && (
                      <Text size={11} weight={600} style={{ typography: { color: INK } }}>
                        {activeSource?.quality ?? 'Source'}
                      </Text>
                    )}
                  </Row>
                </Pressable>
              )}
              {hasCinemaPopovers && Boolean(state.audioTracks?.length) && (
                <Pressable
                  ariaLabel="Audio Track and Voiceover"
                  ariaPressed={popover === 'audio'}
                  onActivate={() => togglePopover('audio')}
                  style={pillBtn(popover === 'audio')}
                >
                  <KgxIcon name="mic" size={14} color={INK} />
                </Pressable>
              )}
              {hasCinemaPopovers && Boolean(state.subtitleTracks?.length) && (
                <Pressable
                  ariaLabel="Subtitles"
                  ariaPressed={popover === 'subtitles'}
                  onActivate={() => togglePopover('subtitles')}
                  style={pillBtn(popover === 'subtitles' || Boolean(state.activeSubtitleId))}
                >
                  <Text size={11} weight={700} style={{ typography: { color: INK } }}>
                    CC
                  </Text>
                </Pressable>
              )}
              {hasCinemaPopovers && (
                <Pressable
                  ariaLabel="Playback Settings"
                  ariaPressed={popover === 'settings'}
                  onActivate={() => togglePopover('settings')}
                  style={pillBtn(popover === 'settings')}
                >
                  <KgxIcon name="sliders" size={14} color={INK} />
                </Pressable>
              )}
            </Row>
          </Row>

          {/* Scrubbable timeline with buffered indicator + chapter markers */}
          <Row align="center" gapPx={10} style={{ layout: { width: pct(100) } }}>
            <Text size={11.5} style={{ typography: { color: INK, tabularNums: true } }}>
              {formatMediaTime(time)}
            </Text>
            <Box style={{ layout: { position: 'relative', flexGrow: 1, minWidth: px(0) } }}>
              {bufferedPct > 0 && (
                <Box
                  ariaHidden
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { left: px(0), top: px(11) },
                      width: pct(bufferedPct),
                      height: px(3),
                    },
                    corners: corners(2, 'round'),
                    material: new SolidMaterial(rgba(255, 255, 255, 0.24)),
                    pointerEvents: 'none',
                  }}
                />
              )}
              {duration > 0 &&
                (state.chapters ?? []).map((ch) => (
                  <Box
                    key={ch.id}
                    ariaHidden
                    style={{
                      layout: {
                        position: 'absolute',
                        inset: {
                          left: pct(Math.min(99, Math.max(1, (ch.startSec / duration) * 100))),
                          top: px(9),
                        },
                        width: px(2),
                        height: px(7),
                      },
                      corners: corners(1, 'round'),
                      material: new SolidMaterial(rgba(255, 255, 255, 0.68)),
                      pointerEvents: 'none',
                    }}
                  />
                ))}
              <Slider
                aria-label="Video timeline"
                min={0}
                max={Math.max(0.1, duration)}
                step={0.05}
                value={Math.min(Math.max(0, duration), time)}
                onChange={callbacks.onSeek}
              />
            </Box>
            <Text size={11.5} style={{ typography: { color: MUTED, tabularNums: true } }}>
              −{formatMediaTime(Math.max(0, duration - time))}
            </Text>
          </Row>
        </Stack>
      </Row>
    </Box>
  );
}
