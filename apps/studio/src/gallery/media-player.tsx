/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  DEFAULT_SUBTITLE_STYLE,
  UnifiedMediaPlayer,
  type MediaAspectMode,
  type MediaPlayerState,
  type SubtitleStylePrefs,
} from '@kgx/shell';
import { Box, Stack, Text } from '@kgx/ui';

const DEMO_SOURCES = [
  {
    id: 'local-4k',
    label: 'Local MKV',
    provider: 'local' as const,
    quality: '4K',
    hdr: true,
    detail: '18.4 GB · HEVC Main10',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
  },
  {
    id: 'jellyfin-1080',
    label: 'Jellyfin (Home)',
    provider: 'jellyfin' as const,
    server: 'Home Server',
    quality: '1080p',
    detail: 'Direct Play · 14.2 Mbps',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
  },
  {
    id: 'lampa-modss',
    label: 'Lampa · MODSS',
    provider: 'lampa' as const,
    server: 'CDN-EU-2',
    quality: '4K',
    hdr: true,
    detail: '6 Dubs · 3 Servers',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
  },
];

const DEMO_AUDIO = [
  { id: 'orig-en', label: 'Original (English)', language: 'en', channels: '5.1', codec: 'EAC3' },
  {
    id: 'dub-ru',
    label: 'Ukrainian / Russian Studio Dub',
    language: 'ru',
    dub: 'HDRezka Studio',
    channels: '5.1',
    codec: 'AAC',
  },
  {
    id: 'dub-uk',
    label: 'Ukrainian Voiceover',
    language: 'uk',
    dub: 'Tak Treba',
    channels: '2.0',
    codec: 'AAC',
  },
];

const DEMO_SUBS = [
  { id: 'sub-en', label: 'English (SDH)', language: 'en', format: 'vtt' as const },
  { id: 'sub-uk', label: 'Ukrainian', language: 'uk', format: 'srt' as const },
  { id: 'sub-ru', label: 'Russian', language: 'ru', format: 'ass' as const },
];

const DEMO_CHAPTERS = [
  { id: 'c1', title: 'Opening', startSec: 0 },
  { id: 'c2', title: 'Bridge Encounter', startSec: 185 },
  { id: 'c3', title: 'Signal Lost', startSec: 420 },
  { id: 'c4', title: 'Finale', startSec: 615 },
];

/** Interactive Component Studio specimen for the shared Unified System Media Player. */
export function MediaPlayerStory(): React.ReactElement {
  const [playing, setPlaying] = React.useState(false);
  const [time, setTime] = React.useState(194);
  const [volume, setVolume] = React.useState(0.76);
  const [muted, setMuted] = React.useState(false);
  const [rate, setRate] = React.useState(1);
  const [aspect, setAspect] = React.useState<MediaAspectMode>('contain');
  const [activeSourceId, setActiveSourceId] = React.useState('lampa-modss');
  const [activeAudioId, setActiveAudioId] = React.useState('orig-en');
  const [activeSubtitleId, setActiveSubtitleId] = React.useState<string | null>('sub-en');
  const [subtitleStyle, setSubtitleStyle] =
    React.useState<SubtitleStylePrefs>(DEFAULT_SUBTITLE_STYLE);
  const [pip, setPip] = React.useState(false);
  const [casting, setCasting] = React.useState(false);

  React.useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => {
      setTime((t) => (t + 0.5 * rate >= 734 ? 0 : t + 0.5 * rate));
    }, 500);
    return () => clearInterval(timer);
  }, [playing, rate]);

  const state: MediaPlayerState = {
    title: 'Tears of Steel',
    subtitle: '2012 · Sci-Fi Short',
    playing,
    time,
    duration: 734,
    bufferedSec: Math.min(734, time + 140),
    rate,
    volume,
    muted,
    aspect,
    pip,
    casting,
    sources: DEMO_SOURCES,
    activeSourceId,
    audioTracks: DEMO_AUDIO,
    activeAudioId,
    subtitleTracks: DEMO_SUBS,
    activeSubtitleId,
    subtitleStyle,
    chapters: DEMO_CHAPTERS,
    activeCueText:
      activeSubtitleId === 'sub-en'
        ? '"The signal is coming from inside the dome."'
        : activeSubtitleId === 'sub-uk'
          ? '«Сигнал надходить зсередини купола.»'
          : activeSubtitleId === 'sub-ru'
            ? '«Сигнал идёт изнутри купола.»'
            : undefined,
  };

  return (
    <Box
      style={{
        layout: { width: pct(100), height: px(420), overflow: 'hidden' },
        corners: corners(16, 'superellipse', 1.4),
        material: new SolidMaterial(rgba(6, 8, 14, 1)),
      }}
    >
      <UnifiedMediaPlayer
        state={state}
        mode="cinema"
        autoHideMs={0}
        surface={
          <Box
            style={{
              layout: {
                width: pct(100),
                height: pct(100),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
              material: new SolidMaterial(rgba(11, 11, 14, 1)),
            }}
          >
            <Stack gapPx={4} align="center">
              <Text
                size={20}
                weight={700}
                style={{ typography: { color: rgba(255, 255, 255, 0.92) } }}
              >
                {state.title}
              </Text>
              <Text size={12} style={{ typography: { color: rgba(206, 220, 248, 0.72) } }}>
                {`${DEMO_SOURCES.find((s) => s.id === activeSourceId)?.label ?? ''} · ${DEMO_AUDIO.find((a) => a.id === activeAudioId)?.label ?? ''}`}
              </Text>
            </Stack>
          </Box>
        }
        callbacks={{
          onPlayPause: () => setPlaying((p) => !p),
          onSeek: (sec) => setTime(sec),
          onProgress: (sec) => setTime(sec),
          onVolumeChange: (v) => {
            setVolume(v);
            setMuted(false);
          },
          onMuteToggle: () => setMuted((m) => !m),
          onRateChange: setRate,
          onAspectChange: setAspect,
          onSelectSource: setActiveSourceId,
          onSelectAudio: setActiveAudioId,
          onSelectSubtitle: setActiveSubtitleId,
          onSubtitleStyleChange: setSubtitleStyle,
          onTogglePip: () => setPip((v) => !v),
          onTriggerCast: () => setCasting((v) => !v),
        }}
      />
    </Box>
  );
}
