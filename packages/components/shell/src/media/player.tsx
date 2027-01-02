/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostVideoProps } from '@kgx/host';
import { corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Image, KgxIcon, KgxSpinner, Pressable, Row, Stack, Text, VideoSurface } from '@kgx/ui';
import { MediaControlBar } from './controls.js';
import {
  DEFAULT_SUBTITLE_STYLE,
  type MediaChromeMode,
  type MediaPlayerCallbacks,
  type MediaPlayerState,
} from './types.js';

export interface UnifiedMediaPlayerProps {
  readonly src?: string;
  readonly poster?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly state: MediaPlayerState;
  readonly callbacks: MediaPlayerCallbacks;
  readonly mode?: MediaChromeMode;
  readonly autoHideMs?: number;
  /** Optional custom video surface (e.g., native decoder canvas or testbench canvas). */
  readonly surface?: React.ReactNode;
  /** Optional native GPU frame generator for `VideoSurface` (`KgxVideo`). */
  readonly frameSource?: HostVideoProps['frameSource'];
}

/**
 * Flagship Unified System Media Player (Apple TV / QuickTime grade) shared across `Movies`,
 * `Viewer` (`Preview`), `Photos`, and the KazumiGX Component Studio.
 *
 * Renders edge-to-edge video (native `<VideoSurface>` with optional ambilight or caller-supplied
 * hardware decoder canvas), styled subtitle overlay, top glass title/close chrome in cinema mode,
 * and auto-hiding Liquid Glass `MediaControlBar` with the live animated `VolumeIcon`.
 */
export function UnifiedMediaPlayer({
  src,
  poster,
  headers,
  state,
  callbacks,
  mode = 'cinema',
  autoHideMs = 3000,
  surface,
  frameSource,
}: UnifiedMediaPlayerProps): React.ReactElement {
  const [size, setSize] = React.useState({ width: 720, height: 420 });
  const [hudVisible, setHudVisible] = React.useState(true);
  const videoRef = React.useRef<unknown>(null);
  const hideTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const wakeHud = React.useCallback(() => {
    setHudVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (!state.playing || autoHideMs <= 0) return;
    hideTimer.current = setTimeout(() => setHudVisible(false), autoHideMs);
  }, [state.playing, autoHideMs]);

  React.useEffect(() => {
    if (!state.playing) {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      setHudVisible(true);
      return undefined;
    }
    wakeHud();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [state.playing, wakeHud]);

  // Synchronize HTML5 video element playback rate / seek / play state when DOM videoRef is active.
  React.useEffect(() => {
    const el = videoRef.current as {
      play?: () => Promise<void>;
      pause?: () => void;
      playbackRate?: number;
      currentTime?: number;
      readyState?: number;
    } | null;
    if (!el) return;
    if (typeof el.playbackRate === 'number') el.playbackRate = state.rate;
    if (typeof el.currentTime === 'number' && Math.abs(el.currentTime - state.time) > 1.2) {
      el.currentTime = state.time;
    }
    if (state.playing) void el.play?.().catch(() => undefined);
    else el.pause?.();
  }, [state.playing, state.rate, state.time, src]);

  const subStyle = state.subtitleStyle ?? DEFAULT_SUBTITLE_STYLE;
  const activeSource = state.sources?.find((s) => s.id === state.activeSourceId);
  const activeUrl = activeSource?.url ?? src;
  const [buffering, setBuffering] = React.useState(Boolean(frameSource || activeUrl));

  React.useEffect(() => {
    setBuffering(Boolean(frameSource || activeUrl));
  }, [activeUrl, frameSource]);

  return (
    <Box
      dataKind="unified-media-player"
      role="region"
      ariaLabel={state.title ?? 'Media Player'}
      onLayout={(rect) => setSize({ width: rect.width, height: rect.height })}
      onPointerMoveEvent={wakeHud}
      onPointerDownEvent={wakeHud}
      style={{
        layout: {
          position: 'relative',
          width: pct(100),
          height: pct(100),
          overflow: 'hidden',
        },
        material: new SolidMaterial(rgba(4, 6, 10, 1)),
      }}
    >
      {/* Video layer */}
      <Box
        onPress={callbacks.onPlayPause}
        style={{ layout: { position: 'absolute', inset: insets(0) } }}
      >
        {surface ?? (
          <VideoSurface
            videoRef={videoRef}
            src={activeUrl}
            frameSource={frameSource}
            poster={poster}
            headers={headers}
            autoPlay={state.playing}
            muted={state.muted}
            volume={state.volume}
            loop={state.loop}
            playsInline
            controls={false}
            objectFit={state.aspect ?? 'contain'}
            ambilight={false}
            onLoadedData={() => setBuffering(false)}
            onPlaying={() => setBuffering(false)}
            onTimeUpdate={(ev) => {
              if (!Number.isFinite(ev.currentTime)) return;
              setBuffering(false);
              if (callbacks.onProgress) callbacks.onProgress(ev.currentTime);
              else callbacks.onSeek(ev.currentTime);
            }}
            style={{ layout: { width: pct(100), height: pct(100) } }}
          />
        )}
        {!surface && buffering && state.playing && (
          <Box
            style={{
              layout: { position: 'absolute', inset: insets(0), alignItems: 'center', justifyContent: 'center' },
              pointerEvents: 'none',
            }}
          >
            {poster && (
              <Box style={{ layout: { position: 'absolute', inset: insets(0) }, opacity: 0.36 }}>
                <Image src={poster} alt={state.title ?? ''} objectFit="cover" style={{ layout: { width: pct(100), height: pct(100) } }} />
              </Box>
            )}
            <Row
              align="center"
              gapPx={10}
              style={{
                layout: { padding: insets(10, 18) },
                corners: corners(999, 'round'),
                material: new SolidMaterial(rgba(12, 14, 18, 0.78)),
                border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.16) },
              }}
            >
              <KgxSpinner size={16} />
              <Text size={13} weight={600} style={{ typography: { color: rgba(255, 255, 255, 0.92) } }}>
                {activeSource?.quality ? `Loading ${activeSource.quality}…` : 'Loading stream…'}
              </Text>
            </Row>
          </Box>
        )}
      </Box>

      {/* Top cinema header bar */}
      {mode === 'cinema' && (state.title || callbacks.onClose) && (
        <Row
          justify="between"
          align="center"
          gapPx={12}
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(12), left: px(14), right: px(14) },
              padding: insets(8, 14),
              zIndex: 25,
            },
            corners: corners(16, 'superellipse', 1.4),
            material: new SolidMaterial(rgba(14, 16, 22, 0.72)),
            border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.16) },
            opacity: hudVisible ? 1 : 0,
            pointerEvents: hudVisible ? 'auto' : 'none',
          }}
        >
          <Row gapPx={10} align="center" style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
            {callbacks.onClose && (
              <Pressable
                ariaLabel="Back to details"
                onActivate={callbacks.onClose}
                style={{
                  layout: {
                    width: px(28),
                    height: px(28),
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                  corners: corners(14, 'round'),
                  material: new SolidMaterial(rgba(255, 255, 255, 0.12)),
                }}
              >
                <KgxIcon name="arrow-left" size={14} color={rgba(255, 255, 255)} />
              </Pressable>
            )}
            <Stack gapPx={0} style={{ layout: { minWidth: px(0) } }}>
              {state.title && (
                <Text
                  size={13.5}
                  weight={700}
                  style={{ typography: { color: rgba(255, 255, 255, 0.96), truncate: true } }}
                >
                  {state.title}
                </Text>
              )}
              {(state.subtitle || activeSource) && (
                <Text
                  size={11}
                  style={{ typography: { color: rgba(210, 224, 248, 0.76), truncate: true } }}
                >
                  {[
                    state.subtitle,
                    activeSource ? `${activeSource.label} · ${activeSource.quality}` : undefined,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              )}
            </Stack>
          </Row>
        </Row>
      )}

      {/* Customizable subtitle cue overlay */}
      {state.activeSubtitleId && state.activeCueText && (
        <Row
          justify="center"
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(28), right: px(28), bottom: px(hudVisible ? 108 : 32) },
              zIndex: 20,
            },
            pointerEvents: 'none',
          }}
        >
          <Box
            style={{
              layout: { padding: insets(6, 14) },
              corners: corners(10, 'round'),
              material: new SolidMaterial(rgba(8, 10, 14, 0.74 * subStyle.opacity)),
            }}
          >
            <Text
              size={subStyle.fontSize}
              weight={600}
              style={{
                typography: {
                  color: rgba(255, 255, 255, subStyle.opacity),
                  align: 'center',
                },
              }}
            >
              {state.activeCueText}
            </Text>
          </Box>
        </Row>
      )}

      <MediaControlBar
        state={state}
        callbacks={callbacks}
        mode={mode}
        width={size.width}
        visible={hudVisible}
      />
    </Box>
  );
}
