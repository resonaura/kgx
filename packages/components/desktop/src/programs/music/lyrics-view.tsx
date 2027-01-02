/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, GradientMaterial, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, ScrollView, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { CoverArt, MiniSpectrum, QualityBadge, SourcePill } from './shared.js';
import type { MusicSession } from './session.js';
import type { LyricLine, MusicState } from './types.js';

function findActiveLineIndex(lines: readonly LyricLine[], posMs: number): number {
  let active = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if ((lines[i]?.startMs ?? 0) <= posMs) active = i;
    else break;
  }
  return active;
}

/**
 * Immersive Apple Music Karaoke-Style Synced Lyrics View (Split or Full-Window):
 * - Dynamic animated multi-orb mesh gradient extracted in real time from current track artwork
 * - Line-by-line & word-by-word synced karaoke highlighting
 * - Click any line to seek immediately
 * - Ambient FFT visualizer strip
 */
export function MusicLyricsView({
  session,
  state,
}: {
  readonly session: MusicSession;
  readonly state: MusicState;
}): React.ReactElement | null {
  const t = useTranslation();
  const [phase, setPhase] = React.useState(0);

  React.useEffect(() => {
    if (state.lyricsMode === 'off') return;
    const timer = setInterval(() => setPhase((p) => (p + 0.04) % (Math.PI * 2)), 90);
    return () => clearInterval(timer);
  }, [state.lyricsMode]);

  if (state.lyricsMode === 'off') return null;

  const full = state.lyricsMode === 'full';
  const track = state.currentTrack;
  const pal = state.palette;
  const effectivePos = Math.max(0, state.positionMs + state.lyrics.offsetMs);
  const activeIdx = findActiveLineIndex(state.lyrics.lines, effectivePos);

  const orb1X = 0.28 + Math.sin(phase) * 0.14;
  const orb1Y = 0.26 + Math.cos(phase * 0.8) * 0.12;
  const orb2X = 0.74 + Math.cos(phase * 0.7) * 0.15;
  const orb2Y = 0.72 + Math.sin(phase * 0.9) * 0.12;

  const baseGrad = new GradientMaterial(
    [
      { offset: 0, color: rgba(pal.secondary[0], pal.secondary[1], pal.secondary[2], 0.96) },
      { offset: 0.55, color: rgba(pal.tertiary[0], pal.tertiary[1], pal.tertiary[2], 0.96) },
      { offset: 1, color: rgba(12, 14, 22, 0.98) },
    ],
    145,
  );
  const orb1 = new GradientMaterial(
    [
      { offset: 0, color: rgba(pal.primary[0], pal.primary[1], pal.primary[2], 0.72) },
      { offset: 1, color: rgba(pal.primary[0], pal.primary[1], pal.primary[2], 0) },
    ],
    0,
    'radial',
    undefined,
    { centerX: orb1X, centerY: orb1Y, radiusX: 0.65, radiusY: 0.65, shape: 'circle' },
  );
  const orb2 = new GradientMaterial(
    [
      { offset: 0, color: rgba(pal.accent[0], pal.accent[1], pal.accent[2], 0.54) },
      { offset: 1, color: rgba(pal.accent[0], pal.accent[1], pal.accent[2], 0) },
    ],
    0,
    'radial',
    undefined,
    { centerX: orb2X, centerY: orb2Y, radiusX: 0.58, radiusY: 0.58, shape: 'circle' },
  );

  return (
    <Box
      dataKind="music-lyrics"
      style={{
        layout: {
          position: full ? 'absolute' : 'relative',
          ...(full
            ? { inset: insets(0), zIndex: 40 }
            : { width: px(390), height: pct(100), flexShrink: 0 }),
          overflow: 'hidden',
        },
        material: baseGrad,
        border: full ? undefined : { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.12) },
      }}
    >
      {/* Animated multi-orb artwork mesh layers */}
      <Box
        ariaHidden
        style={{
          layout: { position: 'absolute', inset: insets(0) },
          material: orb1,
          pointerEvents: 'none',
        }}
      />
      <Box
        ariaHidden
        style={{
          layout: { position: 'absolute', inset: insets(0) },
          material: orb2,
          pointerEvents: 'none',
        }}
      />

      <Stack
        gapPx={0}
        style={{ layout: { position: 'relative', width: pct(100), height: pct(100) } }}
      >
        {/* Lyrics Header */}
        <Row
          align="center"
          justify="between"
          style={{ layout: { padding: insets(14, 18), flexShrink: 0 } }}
        >
          <Row align="center" gapPx={8}>
            <Text
              size={13}
              weight={700}
              style={{ typography: { color: rgba(255, 255, 255, 0.94) } }}
            >
              {t('musicLyrics')}
            </Text>
            {state.lyrics.source !== 'none' && (
              <Box
                style={{
                  layout: { padding: insets(2, 7) },
                  corners: corners(6, 'round'),
                  material: new SolidMaterial(rgba(255, 255, 255, 0.14)),
                }}
              >
                <Text
                  size={10}
                  weight={600}
                  style={{ typography: { color: rgba(255, 255, 255, 0.85) } }}
                >
                  {state.lyrics.kind === 'word-synced' ? 'Word-Synced · ' : ''}
                  {state.lyrics.source}
                </Text>
              </Box>
            )}
          </Row>
          <Row align="center" gapPx={6}>
            <Pressable
              ariaLabel={full ? 'Split lyrics view' : 'Full-window lyrics'}
              onActivate={() => session.setLyricsMode(full ? 'split' : 'full')}
              style={{
                layout: { padding: insets(6) },
                corners: corners(8, 'round'),
                material: new SolidMaterial(rgba(255, 255, 255, 0.14)),
                cursor: 'pointer',
              }}
            >
              <KgxIcon
                name={full ? 'columns' : 'app-window'}
                size={14}
                color={rgba(255, 255, 255, 0.94)}
              />
            </Pressable>
            <Pressable
              ariaLabel="Close lyrics"
              onActivate={() => session.setLyricsMode('off')}
              style={{
                layout: { padding: insets(6) },
                corners: corners(8, 'round'),
                material: new SolidMaterial(rgba(255, 255, 255, 0.14)),
                cursor: 'pointer',
              }}
            >
              <KgxIcon name="close" size={14} color={rgba(255, 255, 255, 0.94)} />
            </Pressable>
          </Row>
        </Row>

        <Row
          align="stretch"
          gapPx={28}
          style={{
            layout: {
              flexGrow: 1,
              minHeight: px(0),
              padding: full ? insets(12, 48, 28, 48) : insets(4, 18, 18, 18),
            },
          }}
        >
          {/* Full-Window Left Artwork Hero */}
          {full && track && (
            <Stack
              align="center"
              justify="center"
              gapPx={16}
              style={{ layout: { width: px(320), flexShrink: 0 } }}
            >
              <CoverArt
                url={track.artworkUrl}
                seed={`${track.artist}:${track.album}`}
                size={280}
                radius={22}
              />
              <Stack align="center" gapPx={4}>
                <Text
                  size={20}
                  weight={700}
                  style={{ typography: { color: rgba(255, 255, 255, 0.98), align: 'center' } }}
                >
                  {track.title}
                </Text>
                <Text
                  size={14}
                  style={{ typography: { color: rgba(255, 255, 255, 0.72), align: 'center' } }}
                >
                  {track.artist} — {track.album}
                </Text>
              </Stack>
              <Row align="center" gapPx={8}>
                <SourcePill source={track.source} />
                <QualityBadge label={track.qualityBadge} />
              </Row>
              <MiniSpectrum
                fft={state.fft}
                playing={state.playing}
                count={18}
                height={24}
                color={rgba(255, 255, 255, 0.85)}
              />
            </Stack>
          )}

          {/* Synced Karaoke Lyrics Scroll Stream */}
          <ScrollView style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
            <Stack gapPx={18} style={{ layout: { padding: insets(24, 6, 80, 6) } }}>
              {state.lyricsLoading && (
                <Text size={15} style={{ typography: { color: rgba(255, 255, 255, 0.7) } }}>
                  {t('musicLoadingLyrics')}
                </Text>
              )}
              {!state.lyricsLoading &&
                state.lyrics.lines.length > 0 &&
                state.lyrics.lines.map((line, idx) => {
                  const isActive = idx === activeIdx;
                  const distance = activeIdx >= 0 ? Math.abs(idx - activeIdx) : 1;
                  const lineOpacity = isActive ? 1 : distance === 1 ? 0.52 : 0.3;
                  return (
                    <Pressable
                      key={`${line.startMs}-${idx}`}
                      ariaLabel={`Seek to ${line.text}`}
                      onActivate={() => void session.seek(line.startMs)}
                      style={{
                        layout: {
                          width: pct(100),
                          padding: insets(6, 10),
                        },
                        corners: corners(12, 'round'),
                        material: new SolidMaterial(
                          isActive ? rgba(255, 255, 255, 0.1) : rgba(0, 0, 0, 0),
                        ),
                        opacity: lineOpacity,
                        cursor: 'pointer',
                      }}
                    >
                      {line.words.length > 0 ? (
                        <Row wrap gapPx={6}>
                          {line.words.map((w, wi) => {
                            const wordSung = isActive && effectivePos >= w.startMs;
                            const wordNow =
                              isActive && effectivePos >= w.startMs && effectivePos <= w.endMs;
                            return (
                              <Text
                                key={`${w.startMs}-${wi}`}
                                size={full ? (isActive ? 28 : 22) : isActive ? 20 : 16}
                                weight={isActive ? 700 : 600}
                                style={{
                                  typography: {
                                    lineHeight: 1.32,
                                    color: wordNow
                                      ? rgba(255, 255, 255, 1)
                                      : wordSung
                                        ? rgba(255, 255, 255, 0.92)
                                        : rgba(255, 255, 255, 0.55),
                                  },
                                }}
                              >
                                {w.text.trim()}
                              </Text>
                            );
                          })}
                        </Row>
                      ) : (
                        <Text
                          size={full ? (isActive ? 28 : 22) : isActive ? 20 : 16}
                          weight={isActive ? 700 : 600}
                          style={{
                            typography: {
                              lineHeight: 1.32,
                              color: isActive ? rgba(255, 255, 255, 1) : rgba(255, 255, 255, 0.8),
                            },
                          }}
                        >
                          {line.text}
                        </Text>
                      )}
                    </Pressable>
                  );
                })}
              {!state.lyricsLoading && state.lyrics.lines.length === 0 && state.lyrics.plain && (
                <Text
                  size={full ? 18 : 14}
                  style={{
                    typography: {
                      lineHeight: 1.65,
                      color: rgba(255, 255, 255, 0.86),
                    },
                  }}
                >
                  {state.lyrics.plain}
                </Text>
              )}
              {!state.lyricsLoading && state.lyrics.lines.length === 0 && !state.lyrics.plain && (
                <Stack align="center" gapPx={8} style={{ layout: { padding: insets(48, 12) } }}>
                  <KgxIcon name="music" size={30} color={rgba(255, 255, 255, 0.55)} />
                  <Text size={14} style={{ typography: { color: rgba(255, 255, 255, 0.72) } }}>
                    {t('musicNoLyrics')}
                  </Text>
                </Stack>
              )}
            </Stack>
          </ScrollView>
        </Row>
      </Stack>
    </Box>
  );
}
