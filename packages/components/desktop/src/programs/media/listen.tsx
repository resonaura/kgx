/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Box, KgxIcon, Pressable, Row, Slider, Stack, Text } from '@kgx/ui';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { useTranslation } from '../../locale/i18n.js';
import { formatDuration, mimeOf, type MediaBridge } from './types.js';

import { AudioButton } from './art/button.js';
import { FileArt } from './art/paper.js';
let stopPrevious: (() => void) | undefined;

type Track = Awaited<ReturnType<NonNullable<MediaBridge['openAudio']>>>;

function browserTrack(audio: HTMLAudioElement): Track {
  return {
    duration: audio.duration,
    play: (time, signal) =>
      new Promise<void>((resolve, reject) => {
        const finish = (err?: unknown) => {
          audio.pause();
          audio.onended = audio.onerror = null;
          signal.removeEventListener('abort', abort);
          if (err) reject(err);
          else resolve();
        };
        const abort = () => finish();
        signal.addEventListener('abort', abort, { once: true });
        audio.onended = () => finish();
        audio.onerror = () => finish(audio.error ?? new Error('Playback failed'));
        audio.currentTime = time;
        void audio.play().catch(finish);
      }),
  };
}

export function Listen({
  media,
  source,
  name,
  width,
  inline,
}: {
  readonly inline?: { readonly hover: boolean; readonly close: () => void };
  readonly media: MediaBridge;
  readonly source: string | Uint8Array;
  readonly name: string;
  readonly width: number;
}) {
  const t = useTranslation();
  const [track, ready] = React.useState<Track>();
  const [time, show] = React.useState(0);
  const [playing, play] = React.useState(!!inline);
  const [failed, fail] = React.useState(false);
  const [seek, move] = React.useReducer((n) => n + 1, 0);
  const position = React.useRef(0);
  React.useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    if (typeof source === 'string' && media.openAudio) {
      void media.openAudio(source, signal).then(
        (data) => {
          if (!signal.aborted) ready(data);
        },
        () => {
          if (!signal.aborted) fail(true);
        },
      );
      return () => controller.abort();
    }
    if (typeof Audio === 'undefined' || typeof URL.createObjectURL !== 'function') {
      fail(true);
      return;
    }
    let url: string | undefined;
    const load = async () => {
      const bytes = typeof source === 'string' ? await media.read(source) : source;
      if (signal.aborted) return;
      url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mimeOf(name) }));
      audio.src = url;
    };
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) ready(browserTrack(audio));
      else fail(true);
    };
    audio.onerror = () => fail(true);
    void load().catch(() => {
      if (!signal.aborted) fail(true);
    });
    return () => {
      controller.abort();
      audio.pause();
      audio.onloadedmetadata = audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
      if (url) URL.revokeObjectURL(url);
    };
  }, [source, name, media]);
  React.useEffect(() => {
    if (!playing || failed) return;
    stopPrevious?.();
    const stop = () => play(false);
    stopPrevious = stop;
    return () => {
      if (stopPrevious === stop) stopPrevious = undefined;
    };
  }, [playing, failed]);
  React.useEffect(() => {
    if (!track || !playing || failed) return;
    const control = new AbortController();
    const at = position.current >= track.duration ? 0 : position.current;
    const start = performance.now() + 70;
    const timer = setInterval(() => {
      position.current = Math.min(
        track.duration,
        at + Math.max(0, performance.now() - start) / 1000,
      );
      show(position.current);
    }, 125);
    const debounce = setTimeout(() => {
      void track.play(at, control.signal).then(
        () => {
          if (control.signal.aborted) return;
          play(false);
          position.current = track.duration;
          show(track.duration);
        },
        () => {
          if (!control.signal.aborted) {
            play(false);
            fail(true);
          }
        },
      );
    }, 70);
    return () => {
      control.abort();
      clearTimeout(debounce);
      clearInterval(timer);
    };
  }, [playing, seek, track, failed]);
  if (inline) {
    if (!inline.hover && (!playing || failed)) return null;
    return (
      <AudioButton
        size={width}
        playing={playing && !failed}
        failed={failed}
        progress={track && time < track.duration ? time / track.duration : 0}
        toggle={() => {
          if (failed) inline.close();
          else play((on) => !on);
        }}
      />
    );
  }
  if (failed) return <Text tone="secondary">{t('There is no preview of this file.')}</Text>;
  return (
    <Stack
      align="center"
      gapPx={16}
      style={{
        layout: { width: px(Math.max(140, Math.min(396, width - 32))), padding: insets(12) },
      }}
    >
      <FileArt name={name} size={114} />
      <Text size={16} weight={600}>
        {name}
      </Text>
      <Row gapPx={10}>
        <Text size={12}>{formatDuration(time)}</Text>
        <Box style={{ layout: { flexGrow: 1, minWidth: px(48) } }}>
          <Slider
            aria-label={name}
            min={0}
            max={track?.duration ?? 1}
            value={time}
            step={0.1}
            onChange={(at) => {
              position.current = at;
              show(at);
              move();
            }}
          />
        </Box>
        <Text size={12} tone="secondary">
          {formatDuration(track?.duration ?? 0)}
        </Text>
      </Row>
      <Pressable
        disabled={!track}
        ariaLabel={playing ? t('Pause') : t('Play')}
        onActivate={() => play((on) => !on)}
        style={{
          layout: { width: px(48), height: px(48), alignItems: 'center', justifyContent: 'center' },
          corners: corners(24),
          material: new SolidMaterial(colorToken('accent')),
        }}
      >
        <KgxIcon name={playing ? 'pause' : 'play'} size={22} color={colorToken('surface')} />
      </Pressable>
    </Stack>
  );
}
