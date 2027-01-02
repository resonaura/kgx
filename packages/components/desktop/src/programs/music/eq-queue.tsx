/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  Glass,
  KgxIcon,
  Pressable,
  Row,
  ScrollView,
  Slider,
  Stack,
  Switch,
  Text,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useWindowMaterial } from '../../view/material.js';
import { CoverArt, MiniSpectrum, SourcePill } from './shared.js';
import type { MusicSession } from './session.js';
import { EQ_FREQUENCIES, type EqPresetId, type MusicState } from './types.js';

const PRESET_LIST: readonly {
  readonly id: Exclude<EqPresetId, 'custom'>;
  readonly label: string;
}[] = [
  { id: 'flat', label: 'Flat' },
  { id: 'acoustic', label: 'Acoustic' },
  { id: 'electronic', label: 'Electronic' },
  { id: 'rock', label: 'Rock' },
  { id: 'late-night', label: 'Late Night' },
  { id: 'vocal', label: 'Vocal' },
  { id: 'bass-boost', label: 'Bass Boost' },
];

/** Floating Right-Side "Playing Next" Queue & History Drawer. */
export function MusicQueueDrawer({
  session,
  state,
}: {
  readonly session: MusicSession;
  readonly state: MusicState;
}): React.ReactElement | null {
  const t = useTranslation();
  const material = useWindowMaterial('vibrancy');
  if (!state.queueOpen) return null;

  const upcoming = state.queue.slice(state.queueIndex + 1);
  return (
    <Stack
      gapPx={0}
      style={{
        layout: { width: px(310), height: pct(100), flexShrink: 0 },
        material,
        border: { width: 1, style: 'solid', color: colorToken('textPrimary', 0.09) },
      }}
    >
      <Row
        align="center"
        justify="between"
        style={{ layout: { padding: insets(14, 14, 10, 14), flexShrink: 0 } }}
      >
        <Text size={14} weight={700}>
          {t('musicUpNext')}
        </Text>
        <Row align="center" gapPx={8}>
          {upcoming.length > 0 && (
            <Pressable
              ariaLabel="Clear queue"
              onActivate={() => session.clearQueue()}
              style={{ cursor: 'pointer' }}
            >
              <Text
                size={11.5}
                weight={600}
                style={{ typography: { color: rgba(255, 86, 118, 1) } }}
              >
                Clear
              </Text>
            </Pressable>
          )}
          <Pressable
            ariaLabel="Close queue"
            onActivate={() => session.toggleQueue()}
            style={{ cursor: 'pointer' }}
          >
            <KgxIcon name="close" size={14} color={colorToken('textSecondary')} />
          </Pressable>
        </Row>
      </Row>

      <ScrollView style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
        <Stack gapPx={12} style={{ layout: { padding: insets(4, 12, 20, 12) } }}>
          {state.currentTrack && (
            <Stack gapPx={6}>
              <Text size={11} weight={700} tone="secondary">
                NOW PLAYING
              </Text>
              <Box
                style={{
                  layout: { padding: insets(8) },
                  corners: corners(10, 'round'),
                  material: new SolidMaterial(rgba(250, 48, 92, 0.14)),
                }}
              >
                <Row align="center" gapPx={10}>
                  <CoverArt
                    url={state.currentTrack.artworkUrl}
                    seed={state.currentTrack.title}
                    size={38}
                    radius={7}
                  />
                  <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                    <Text size={12.5} weight={600} style={{ typography: { truncate: true } }}>
                      {state.currentTrack.title}
                    </Text>
                    <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                      {state.currentTrack.artist}
                    </Text>
                  </Stack>
                  <SourcePill source={state.currentTrack.source} compact />
                </Row>
              </Box>
            </Stack>
          )}

          <Stack gapPx={4}>
            <Text size={11} weight={700} tone="secondary">
              PLAYING NEXT ({upcoming.length})
            </Text>
            {upcoming.length === 0 ? (
              <Text size={12} tone="secondary">
                Queue is empty.
              </Text>
            ) : (
              upcoming.map((tr, i) => (
                <Pressable
                  key={`${tr.id}-${i}`}
                  ariaLabel={`Play ${tr.title}`}
                  onActivate={() => void session.playTrack(tr, state.queue)}
                  style={{
                    layout: { padding: insets(6, 8), width: pct(100) },
                    corners: corners(8, 'round'),
                    material: new SolidMaterial(colorToken('textPrimary', 0.03)),
                    cursor: 'pointer',
                  }}
                >
                  <Row align="center" gapPx={8}>
                    <CoverArt url={tr.artworkUrl} seed={tr.title} size={32} radius={6} />
                    <Stack gapPx={0} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                      <Text size={12} weight={500} style={{ typography: { truncate: true } }}>
                        {tr.title}
                      </Text>
                      <Text size={10.5} tone="secondary" style={{ typography: { truncate: true } }}>
                        {tr.artist}
                      </Text>
                    </Stack>
                    <SourcePill source={tr.source} compact />
                  </Row>
                </Pressable>
              ))
            )}
          </Stack>

          {state.history.length > 0 && (
            <Stack gapPx={4}>
              <Text size={11} weight={700} tone="secondary">
                RECENTLY PLAYED
              </Text>
              {state.history.slice(0, 8).map((tr) => (
                <Pressable
                  key={`hist-${tr.id}`}
                  ariaLabel={`Replay ${tr.title}`}
                  onActivate={() => void session.playTrack(tr, state.history)}
                  style={{
                    layout: { padding: insets(5, 8), width: pct(100) },
                    corners: corners(8, 'round'),
                    cursor: 'pointer',
                  }}
                >
                  <Row align="center" gapPx={8}>
                    <CoverArt url={tr.artworkUrl} seed={tr.title} size={28} radius={5} />
                    <Stack gapPx={0} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                      <Text size={11.5} style={{ typography: { truncate: true } }}>
                        {tr.title}
                      </Text>
                      <Text size={10} tone="secondary" style={{ typography: { truncate: true } }}>
                        {tr.artist}
                      </Text>
                    </Stack>
                  </Row>
                </Pressable>
              ))}
            </Stack>
          )}
        </Stack>
      </ScrollView>
    </Stack>
  );
}

/** 10-Band Parametric Equalizer, ReplayGain, Crossfade (0–12s) & Exclusive Passthrough Sheet. */
export function MusicEqModal({
  session,
  state,
}: {
  readonly session: MusicSession;
  readonly state: MusicState;
}): React.ReactElement | null {
  const t = useTranslation();
  if (!state.eqOpen) return null;
  const { eq } = state;

  return (
    <Box
      role="dialog"
      ariaLabel={t('musicEqualizer')}
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          zIndex: 70,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: insets(24),
        },
        material: new SolidMaterial(rgba(0, 0, 0, 0.36)),
      }}
    >
      <Glass
        paddingPx={20}
        radiusPx={18}
        style={{ layout: { width: px(600), maxWidth: pct(100) } }}
      >
        <Stack gapPx={16}>
          <Row align="center" justify="between">
            <Row align="center" gapPx={10}>
              <Text size={16} weight={700}>
                {t('musicEqualizer')}
              </Text>
              <MiniSpectrum fft={state.fft} playing={state.playing} count={14} height={16} />
            </Row>
            <Row align="center" gapPx={10}>
              <Switch
                checked={eq.enabled}
                onChange={(enabled) => session.updateEq({ ...eq, enabled })}
                aria-label="Enable Equalizer"
              />
              <Button variant="secondary" size="sm" onPress={() => session.setEqOpen(false)}>
                Done
              </Button>
            </Row>
          </Row>

          {/* Presets */}
          <Row gapPx={6} wrap>
            {PRESET_LIST.map((p) => (
              <Pressable
                key={p.id}
                ariaLabel={`Preset ${p.label}`}
                onActivate={() => session.applyEqPreset(p.id)}
                style={{
                  layout: { padding: insets(5, 11) },
                  corners: corners(12, 'round'),
                  material: new SolidMaterial(
                    eq.preset === p.id ? rgba(250, 48, 92, 0.24) : colorToken('textPrimary', 0.06),
                  ),
                  cursor: 'pointer',
                }}
              >
                <Text size={11.5} weight={eq.preset === p.id ? 700 : 500}>
                  {p.label}
                </Text>
              </Pressable>
            ))}
          </Row>

          {/* 10 Parametric Frequency Bands */}
          <Stack gapPx={8}>
            {EQ_FREQUENCIES.map((freq, idx) => {
              const gain = eq.gainsDb[idx] ?? 0;
              const label = freq >= 1000 ? `${freq / 1000} kHz` : `${freq} Hz`;
              return (
                <Row key={freq} align="center" gapPx={10}>
                  <Text
                    size={11}
                    tone="secondary"
                    style={{ layout: { width: px(46), flexShrink: 0 } }}
                  >
                    {label}
                  </Text>
                  <Box style={{ layout: { flexGrow: 1 } }}>
                    <Slider
                      aria-label={`${label} gain`}
                      size="sm"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={gain}
                      onChange={(val) => session.setEqBand(idx, val)}
                      accentColor={rgba(250, 48, 92, 0.92)}
                    />
                  </Box>
                  <Text
                    size={11}
                    tone="secondary"
                    style={{
                      layout: { width: px(44), flexShrink: 0 },
                      typography: { align: 'right' },
                    }}
                  >
                    {gain > 0 ? `+${gain.toFixed(1)}` : gain.toFixed(1)} dB
                  </Text>
                </Row>
              );
            })}
          </Stack>

          {/* Crossfade, Loudness Normalization & Exclusive Passthrough */}
          <Stack
            gapPx={10}
            style={{
              layout: { padding: insets(12) },
              corners: corners(12, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', 0.045)),
            }}
          >
            <Row align="center" gapPx={10}>
              <Text size={12} weight={600} style={{ layout: { width: px(120), flexShrink: 0 } }}>
                Crossfade ({eq.crossfadeSecs.toFixed(0)}s)
              </Text>
              <Box style={{ layout: { flexGrow: 1 } }}>
                <Slider
                  aria-label="Crossfade duration"
                  size="sm"
                  min={0}
                  max={12}
                  step={1}
                  value={eq.crossfadeSecs}
                  onChange={(crossfadeSecs) => session.updateEq({ ...eq, crossfadeSecs })}
                />
              </Box>
            </Row>
            <Row align="center" justify="between">
              <Text size={12}>Loudness Normalization (ReplayGain / EBU R128)</Text>
              <Switch
                checked={eq.loudnessNorm}
                onChange={(loudnessNorm) => session.updateEq({ ...eq, loudnessNorm })}
                aria-label="Loudness Normalization"
              />
            </Row>
            <Row align="center" justify="between">
              <Stack gapPx={1}>
                <Text size={12}>Bit-Perfect Exclusive Sample Rate (PipeWire)</Text>
                <Text size={10.5} tone="secondary">
                  Forces PipeWire clock rate to match native FLAC/ALAC sample rate
                </Text>
              </Stack>
              <Switch
                checked={eq.exclusivePassthrough}
                onChange={(exclusivePassthrough) =>
                  session.updateEq({ ...eq, exclusivePassthrough })
                }
                aria-label="Exclusive Sample Rate Passthrough"
              />
            </Row>
          </Stack>
        </Stack>
      </Glass>
    </Box>
  );
}
