/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { VolumeIcon } from '@kgx/shell';
import { Box, Glass, KgxIcon, Pressable, Row, Slider, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import type { ProgramWindow } from '../host.js';
import { HEADER } from '../tools.js';
import { CoverArt, formatMs, MiniSpectrum, QualityBadge, SourcePill } from './shared.js';
import type { MusicSession } from './session.js';
import type { MusicState } from './types.js';

function TransportBtn({
  label,
  icon,
  active = false,
  size = 16,
  onPress,
}: {
  readonly label: string;
  readonly icon: Parameters<typeof KgxIcon>[0]['name'];
  readonly active?: boolean;
  readonly size?: number;
  readonly onPress: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      ariaPressed={active}
      onActivate={onPress}
      style={{
        layout: {
          width: px(30),
          height: px(30),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        },
        corners: corners(8, 'round'),
        material: new SolidMaterial(active ? rgba(250, 48, 92, 0.2) : rgba(0, 0, 0, 0)),
        cursor: 'pointer',
      }}
    >
      <KgxIcon
        name={icon}
        size={size}
        color={active ? rgba(255, 86, 118, 1) : colorToken('textPrimary', 0.88)}
      />
    </Pressable>
  );
}

/**
 * Top Floating Liquid Glass Transport Bar (macOS Apple Music signature):
 * - Left: Shuffle, Previous, Play/Pause, Next, Repeat
 * - Center: Translucent "LCD" Now Playing capsule with cover thumbnail, title/artist, scrub bar,
 *   quality badge, active source pill, and mini FFT bars
 * - Right: Animated YuzuOS `VolumeIcon` + slider, AirPlay/Chromecast output picker, Lyrics, EQ,
 *   Up Next Queue, and MiniPlayer toggles
 */
export function MusicTransportBar({
  window: _window,
  session,
  state,
}: {
  readonly window: ProgramWindow;
  readonly session: MusicSession;
  readonly state: MusicState;
}): React.ReactElement {
  const t = useTranslation();
  const [castOpen, setCastOpen] = React.useState(false);
  const castPort = session.host.cast;
  const castState = React.useSyncExternalStore(
    (cb) => (castPort ? castPort.subscribe(cb) : () => {}),
    () => castPort?.state(),
    () => castPort?.state(),
  );
  const track = state.currentTrack;
  const duration = Math.max(1, state.durationMs || track?.durationMs || 1);
  const remaining = Math.max(0, duration - state.positionMs);
  const activeCastCount = (castState?.audio.length ?? 0) + (castState?.media ? 1 : 0);

  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          height: px(HEADER + 14),
          padding: insets(8, 14),
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
        },
        border: { width: 1, style: 'solid', color: colorToken('textPrimary', 0.06) },
      }}
    >
      <Row align="center" justify="between" gapPx={14} style={{ layout: { width: pct(100) } }}>
        {/* Left: Playback Transport Controls */}
        <Row align="center" gapPx={4} style={{ layout: { flexShrink: 0 } }}>
          <TransportBtn
            label={t('musicShuffle')}
            icon="sparkles"
            size={14}
            active={state.shuffle}
            onPress={() => session.toggleShuffle()}
          />
          <TransportBtn
            label={t('Previous Track')}
            icon="chevron-left"
            size={18}
            onPress={() => void session.previous()}
          />
          <Pressable
            ariaLabel={state.playing ? t('castPause') : t('castPlay')}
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
              material: new SolidMaterial(rgba(250, 48, 92, 0.92)),
              cursor: 'pointer',
            }}
          >
            <KgxIcon
              name={state.playing ? 'pause' : 'play'}
              size={16}
              color={rgba(255, 255, 255, 0.98)}
            />
          </Pressable>
          <TransportBtn
            label={t('Next Track')}
            icon="chevron-right"
            size={18}
            onPress={() => void session.next()}
          />
          <TransportBtn
            label={`${t('musicRepeat')}: ${state.repeat}`}
            icon="refresh"
            size={14}
            active={state.repeat !== 'off'}
            onPress={() => session.cycleRepeat()}
          />
        </Row>

        {/* Center: Translucent Liquid Glass LCD Now Playing Capsule */}
        <Glass
          paddingPx={0}
          radiusPx={12}
          style={{
            layout: {
              flexGrow: 1,
              maxWidth: px(520),
              minWidth: px(240),
              height: px(48),
              padding: insets(4, 10, 4, 5),
              display: 'flex',
              alignItems: 'center',
            },
            border: { width: 1, style: 'solid', color: colorToken('textPrimary', 0.1) },
          }}
        >
          <Row align="center" gapPx={10} style={{ layout: { width: pct(100) } }}>
            <CoverArt
              url={track?.artworkUrl}
              seed={track ? `${track.artist}:${track.album}` : 'yuzuos-music'}
              size={38}
              radius={7}
            />
            <Stack gapPx={2} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
              <Row align="center" justify="between" gapPx={6}>
                <Row align="center" gapPx={6} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                  <Text size={12.5} weight={600} style={{ typography: { truncate: true } }}>
                    {track ? track.title : t('musicNotPlaying')}
                  </Text>
                  {track && (
                    <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                      {track.artist}
                      {track.album ? ` — ${track.album}` : ''}
                    </Text>
                  )}
                </Row>
                <Row align="center" gapPx={5} style={{ layout: { flexShrink: 0 } }}>
                  {track && <QualityBadge label={track.qualityBadge} />}
                  {track && <SourcePill source={track.source} compact />}
                  <MiniSpectrum fft={state.fft} playing={state.playing} count={6} height={12} />
                </Row>
              </Row>

              <Row align="center" gapPx={6} style={{ layout: { width: pct(100) } }}>
                <Text
                  size={9.5}
                  tone="secondary"
                  style={{ layout: { width: px(30), flexShrink: 0 } }}
                >
                  {formatMs(state.positionMs)}
                </Text>
                <Box style={{ layout: { flexGrow: 1 } }}>
                  <Slider
                    aria-label="Track Position"
                    size="sm"
                    min={0}
                    max={duration}
                    value={Math.min(duration, state.positionMs)}
                    onChange={(val) => void session.seek(val)}
                    accentColor={rgba(250, 48, 92, 0.95)}
                  />
                </Box>
                <Text
                  size={9.5}
                  tone="secondary"
                  style={{
                    layout: { width: px(34), flexShrink: 0 },
                    typography: { align: 'right' },
                  }}
                >
                  -{formatMs(remaining)}
                </Text>
              </Row>
            </Stack>
          </Row>
        </Glass>

        {/* Right: Animated VolumeIcon + Slider, AirPlay/Cast, Lyrics, EQ, Up Next, MiniPlayer */}
        <Row align="center" gapPx={6} style={{ layout: { flexShrink: 0 } }}>
          <Pressable
            ariaLabel={state.muted ? 'Unmute' : 'Mute'}
            onActivate={() => session.toggleMute()}
            style={{ layout: { padding: insets(4) }, cursor: 'pointer' }}
          >
            <VolumeIcon
              level={state.muted ? 0 : Math.round(state.volume * 100)}
              size={17}
              color={colorToken('textPrimary')}
            />
          </Pressable>
          <Box style={{ layout: { width: px(78) } }}>
            <Slider
              aria-label={t('Volume')}
              size="sm"
              min={0}
              max={100}
              value={state.muted ? 0 : Math.round(state.volume * 100)}
              onChange={(v) => void session.setVolume(v / 100, v === 0)}
            />
          </Box>

          {/* AirPlay / Chromecast output picker */}
          <TransportBtn
            label={t('musicCastOutput')}
            icon="radio"
            size={15}
            active={castOpen || activeCastCount > 0}
            onPress={() => setCastOpen((prev) => !prev)}
          />
          <TransportBtn
            label={t('musicLyrics')}
            icon="book-open"
            size={15}
            active={state.lyricsMode !== 'off'}
            onPress={() => session.toggleLyrics()}
          />
          <TransportBtn
            label={t('musicEqualizer')}
            icon="sliders"
            size={15}
            active={state.eqOpen || state.eq.enabled}
            onPress={() => session.setEqOpen(!state.eqOpen)}
          />
          <TransportBtn
            label={t('musicUpNext')}
            icon="list"
            size={15}
            active={state.queueOpen}
            onPress={() => session.toggleQueue()}
          />
          <TransportBtn
            label={t('musicMiniPlayer')}
            icon="app-window"
            size={15}
            active={state.miniPlayer}
            onPress={() => session.toggleMiniPlayer()}
          />
        </Row>
      </Row>

      {/* AirPlay / Chromecast Output Popover wired directly to YuzuOS CastPort */}
      {castOpen && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(HEADER + 10), right: px(16) },
              width: px(270),
              zIndex: 60,
            },
          }}
        >
          <Glass paddingPx={12} radiusPx={14}>
            <Stack gapPx={8}>
              <Row align="center" justify="between">
                <Text size={12.5} weight={700}>
                  {t('musicCastOutput')}
                </Text>
                <Pressable
                  ariaLabel="Close output picker"
                  onActivate={() => setCastOpen(false)}
                  style={{ cursor: 'pointer' }}
                >
                  <KgxIcon name="close" size={14} color={colorToken('textSecondary')} />
                </Pressable>
              </Row>
              <Text size={11} tone="secondary">
                {state.sinkBackend} · {(state.outputSampleRateHz / 1000).toFixed(1)} kHz
              </Text>
              {castState && castState.devices.length > 0 ? (
                castState.devices.map((dev) => {
                  const active = castState.audio.some((c) => c.id === dev.id);
                  return (
                    <Pressable
                      key={dev.id}
                      ariaLabel={dev.name}
                      onActivate={() => {
                        if (active) castPort?.stop('audio', dev.id);
                        else castPort?.audio(dev.id);
                      }}
                      style={{
                        layout: { padding: insets(7, 9), width: pct(100) },
                        corners: corners(8, 'round'),
                        material: new SolidMaterial(
                          active ? rgba(250, 48, 92, 0.2) : colorToken('textPrimary', 0.06),
                        ),
                        cursor: 'pointer',
                      }}
                    >
                      <Row align="center" justify="between">
                        <Row align="center" gapPx={8}>
                          <KgxIcon name="radio" size={14} color={colorToken('textPrimary')} />
                          <Stack gapPx={0}>
                            <Text size={12} weight={600}>
                              {dev.name}
                            </Text>
                            <Text size={10} tone="secondary">
                              {[
                                dev.endpoints.airplay ? 'AirPlay' : null,
                                dev.endpoints.cast ? 'Chromecast' : null,
                              ]
                                .filter(Boolean)
                                .join(' / ') || 'Audio Output'}
                            </Text>
                          </Stack>
                        </Row>
                        {active && <KgxIcon name="check" size={14} color={rgba(255, 76, 112, 1)} />}
                      </Row>
                    </Pressable>
                  );
                })
              ) : (
                <Text size={11.5} tone="secondary">
                  {t('musicNoCastDevices')}
                </Text>
              )}
            </Stack>
          </Glass>
        </Box>
      )}
    </Box>
  );
}
