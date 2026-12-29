/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  type BorderSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { Box, Row, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Button } from '../../kit/button.js';
import {
  getAudioPeaks,
  VoiceVisualizer,
  Waveform,
  type VoiceVisualizerProps,
  type WaveformProps,
} from './waveform.js';
import { useSay } from '../../provider/language.js';

export { getAudioPeaks, VoiceVisualizer, Waveform, type VoiceVisualizerProps, type WaveformProps };

function subtleBorder(): BorderSpec {
  return { width: 1, style: 'solid', color: colorToken('border') };
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

const SPEED_STEPS = [1, 1.25, 1.5, 2] as const;

interface AudioPlayerContextValue {
  readonly playing: boolean;
  readonly togglePlay: () => void;
  readonly currentTime: number;
  readonly duration: number;
  readonly seek: (sec: number) => void;
  readonly playbackRate: number;
  readonly cycleSpeed: () => void;
  readonly muted: boolean;
  readonly toggleMute: () => void;
  readonly peaks: readonly number[];
}

const AudioPlayerContext = React.createContext<AudioPlayerContextValue>({
  playing: false,
  togglePlay: () => {},
  currentTime: 0,
  duration: 0,
  seek: () => {},
  playbackRate: 1,
  cycleSpeed: () => {},
  muted: false,
  toggleMute: () => {},
  peaks: [],
});

export interface AudioPlayerProps {
  readonly src?: string;
  readonly title?: string;
  readonly artist?: string;
  readonly durationSec?: number;
  readonly peaks?: readonly number[];
  readonly isPlaying?: boolean;
  readonly defaultPlaying?: boolean;
  readonly currentTimeSec?: number;
  readonly onPlayChange?: (playing: boolean) => void;
  readonly onSeek?: (sec: number) => void;
  readonly isMuted?: boolean;
  readonly onMuteChange?: (muted: boolean) => void;
  readonly playbackRate?: number;
  readonly onPlaybackRateChange?: (rate: number) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function AudioPlayerRoot({
  src,
  title,
  artist,
  durationSec = 45,
  peaks: propPeaks,
  isPlaying: controlledPlaying,
  defaultPlaying = false,
  currentTimeSec: controlledTime,
  onPlayChange,
  onSeek,
  isMuted: controlledMuted,
  onMuteChange,
  playbackRate: controlledRate,
  onPlaybackRateChange,
  className,
  style,
  children,
}: AudioPlayerProps): React.ReactElement {
  const [internalPlaying, setInternalPlaying] = React.useState(defaultPlaying);
  const [internalTime, setInternalTime] = React.useState(0);
  const [internalMuted, setInternalMuted] = React.useState(false);
  const [internalRate, setInternalRate] = React.useState<number>(1);
  const [detectedDuration, setDetectedDuration] = React.useState<number | null>(null);
  const audioRef = React.useRef<{
    play?: () => Promise<void>;
    pause?: () => void;
    currentTime: number;
    muted: boolean;
    playbackRate: number;
  } | null>(null);

  const playing = controlledPlaying ?? internalPlaying;
  const currentTime = controlledTime ?? internalTime;
  const muted = controlledMuted ?? internalMuted;
  const playbackRate = controlledRate ?? internalRate;
  const duration = detectedDuration ?? durationSec;
  const peaks = React.useMemo(() => propPeaks ?? getAudioPeaks([], 32), [propPeaks]);

  React.useEffect(() => {
    const AudioCtor = (
      globalThis as {
        Audio?: new (url?: string) => {
          play: () => Promise<void>;
          pause: () => void;
          currentTime: number;
          duration: number;
          muted: boolean;
          playbackRate: number;
          onloadedmetadata: (() => void) | null;
          ontimeupdate: (() => void) | null;
          onended: (() => void) | null;
        };
      }
    ).Audio;
    if (!src || !AudioCtor) return;
    const el = new AudioCtor(src);
    audioRef.current = el;
    el.onloadedmetadata = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) setDetectedDuration(el.duration);
    };
    el.ontimeupdate = () => {
      if (controlledTime === undefined) setInternalTime(el.currentTime);
    };
    el.onended = () => {
      if (controlledPlaying === undefined) setInternalPlaying(false);
      onPlayChange?.(false);
    };
    return () => {
      el.pause();
      audioRef.current = null;
    };
  }, [src, controlledTime, controlledPlaying, onPlayChange]);

  React.useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.muted = muted;
      el.playbackRate = playbackRate;
      if (playing) void el.play?.();
      else el.pause?.();
    }
    if (!playing || src) return;
    const timer = setInterval(() => {
      setInternalTime((t) => {
        const next = t + 0.25 * playbackRate;
        if (next >= duration) {
          if (controlledPlaying === undefined) setInternalPlaying(false);
          onPlayChange?.(false);
          return 0;
        }
        return next;
      });
    }, 250);
    return () => clearInterval(timer);
  }, [playing, src, muted, playbackRate, duration, controlledPlaying, onPlayChange]);

  const togglePlay = React.useCallback(() => {
    const next = !playing;
    if (controlledPlaying === undefined) setInternalPlaying(next);
    onPlayChange?.(next);
  }, [playing, controlledPlaying, onPlayChange]);

  const seek = React.useCallback(
    (sec: number) => {
      const clamped = Math.max(0, Math.min(duration, sec));
      if (audioRef.current) audioRef.current.currentTime = clamped;
      if (controlledTime === undefined) setInternalTime(clamped);
      onSeek?.(clamped);
    },
    [duration, controlledTime, onSeek],
  );

  const toggleMute = React.useCallback(() => {
    const next = !muted;
    if (controlledMuted === undefined) setInternalMuted(next);
    onMuteChange?.(next);
  }, [muted, controlledMuted, onMuteChange]);

  const cycleSpeed = React.useCallback(() => {
    const idx = SPEED_STEPS.indexOf(playbackRate as (typeof SPEED_STEPS)[number]);
    const next = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length] ?? 1;
    if (controlledRate === undefined) setInternalRate(next);
    onPlaybackRateChange?.(next);
  }, [playbackRate, controlledRate, onPlaybackRateChange]);

  return (
    <AudioPlayerContext.Provider
      value={{
        playing,
        togglePlay,
        currentTime,
        duration,
        seek,
        playbackRate,
        cycleSpeed,
        muted,
        toggleMute,
        peaks,
      }}
    >
      <Box
        className={className}
        dataKind="audio-player"
        style={composeStyles(
          {
            layout: {
              width: pct(100),
              padding: insets(10, 12),
              display: 'flex',
              direction: 'column',
              gap: px(8),
            },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            corners: corners(12),
            border: subtleBorder(),
          },
          style,
        )}
      >
        {children ?? (
          <>
            {(title || artist) && (
              <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
                <Stack gapPx={1}>
                  {title && (
                    <Text size={13} weight={600}>
                      {title}
                    </Text>
                  )}
                  {artist && (
                    <Text size={11.5} tone="muted">
                      {artist}
                    </Text>
                  )}
                </Stack>
                <AudioPlayerTime />
              </Row>
            )}
            <Row gapPx={10} align="center" style={{ layout: { width: pct(100) } }}>
              <AudioPlayerPlayButton />
              <AudioPlayerWaveform />
              {!title && !artist && <AudioPlayerTime />}
              <AudioPlayerSpeedButton />
              <AudioPlayerMuteButton />
            </Row>
          </>
        )}
      </Box>
    </AudioPlayerContext.Provider>
  );
}

function AudioPlayerPlayButton(): React.ReactElement {
  const t = useSay();
  const { playing, togglePlay } = React.useContext(AudioPlayerContext);
  return (
    <Button
      size="sm"
      variant="primary"
      isIconOnly
      aria-label={playing ? t('Pause') : t('Play')}
      onPress={togglePlay}
    >
      <KgxIcon name={playing ? 'pause' : 'play'} size={14} />
    </Button>
  );
}

function AudioPlayerWaveform(): React.ReactElement {
  const { peaks, currentTime, duration, seek } = React.useContext(AudioPlayerContext);
  const progress = duration > 0 ? currentTime / duration : 0;
  return (
    <Waveform
      peaks={peaks}
      progress={progress}
      height={28}
      onSeek={(ratio) => seek(ratio * duration)}
    />
  );
}

function AudioPlayerTime(): React.ReactElement {
  const { currentTime, duration } = React.useContext(AudioPlayerContext);
  return (
    <Text size={11.5} tone="muted">
      {`${formatDuration(currentTime)} / ${formatDuration(duration)}`}
    </Text>
  );
}

function AudioPlayerSpeedButton(): React.ReactElement {
  const t = useSay();
  const { playbackRate, cycleSpeed } = React.useContext(AudioPlayerContext);
  return (
    <Button size="sm" variant="ghost" aria-label={t('Playback speed')} onPress={cycleSpeed}>
      {`${playbackRate}x`}
    </Button>
  );
}

function AudioPlayerMuteButton(): React.ReactElement {
  const t = useSay();
  const { muted, toggleMute } = React.useContext(AudioPlayerContext);
  return (
    <Button
      size="sm"
      variant="ghost"
      isIconOnly
      aria-label={muted ? t('Unmute') : t('Mute')}
      onPress={toggleMute}
    >
      <KgxIcon name={muted ? 'volume-x' : 'volume-2'} size={15} />
    </Button>
  );
}

export const AudioPlayer = Object.assign(AudioPlayerRoot, {
  PlayButton: AudioPlayerPlayButton,
  Waveform: AudioPlayerWaveform,
  Time: AudioPlayerTime,
  SpeedButton: AudioPlayerSpeedButton,
  MuteButton: AudioPlayerMuteButton,
});
