/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import * as React from 'react';
import type { RenderContext } from '@kgx/host';
import type { HostVideoEvent, HostVideoProps } from '@kgx/host';
import { collectDataAttrs, mergeSurfaceStyle } from './dom-helpers.js';
import { compileStyleToReactCss } from './react-dom.js';
import { assignRef } from '@kgx/host';
import { playbackVolume, type MediaSize } from '@kgx/host';
import { observeAmbientVideo } from './media/ambient.js';
import { createDomPixelSampler } from './media/sample.js';

function extractYouTubeId(src: string | undefined): string | null {
  if (!src) return null;
  const match = src.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtube-nocookie\.com\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  );
  return match?.[1] ?? null;
}

function wrapVideoEvent(event: React.SyntheticEvent<HTMLVideoElement>): HostVideoEvent {
  const el = event.currentTarget;
  return {
    currentTime: el.currentTime,
    duration: el.duration,
    width: el.videoWidth,
    height: el.videoHeight,
    errorCode: el.error?.code,
    target: el,
  };
}

function DomYouTubeEmbed({
  youtubeId,
  props,
  baseStyle,
  dataProps,
}: {
  readonly youtubeId: string;
  readonly props: HostVideoProps;
  readonly baseStyle: React.CSSProperties;
  readonly dataProps: Record<string, string | undefined>;
}): React.ReactElement {
  const iframeRef = React.useRef<HTMLIFrameElement | null>(null);
  const initialMuted = React.useRef(Boolean(props.muted));
  const embedSrc = React.useMemo(() => {
    const q = new URLSearchParams({
      autoplay: props.autoPlay ? '1' : '0',
      mute: initialMuted.current ? '1' : '0',
      controls: props.controls ? '1' : '0',
      loop: props.loop ? '1' : '0',
      playlist: youtubeId,
      rel: '0',
      modestbranding: '1',
      playsinline: '1',
      enablejsapi: '1',
      vq: 'hd1080',
    });
    return `https://www.youtube-nocookie.com/embed/${youtubeId}?${q.toString()}`;
  }, [youtubeId, props.autoPlay, props.controls, props.loop]);

  React.useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const func = props.muted ? 'mute' : 'unMute';
    win.postMessage(JSON.stringify({ event: 'command', func, args: '' }), '*');
  }, [props.muted]);

  const isCover = props.objectFit === 'cover' && !props.controls;
  return (
    <div
      id={props.id}
      className={props.className}
      data-kgx-kind="video"
      data-kgx-video-embed="youtube"
      {...dataProps}
      style={{
        ...baseStyle,
        position: baseStyle.position ?? 'relative',
        overflow: 'hidden',
      }}
    >
      <iframe
        ref={iframeRef}
        src={embedSrc}
        title="Video trailer"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        onLoad={() => {
          const win = iframeRef.current?.contentWindow;
          win?.postMessage(
            JSON.stringify({ event: 'command', func: 'setPlaybackQuality', args: ['hd1080'] }),
            '*',
          );
        }}
        style={
          isCover
            ? {
                position: 'absolute',
                top: '50%',
                left: '50%',
                width: '122%',
                height: '122%',
                transform: 'translate(-50%, -50%)',
                border: 'none',
                pointerEvents: 'none',
              }
            : {
                display: 'block',
                width: '100%',
                height: '100%',
                border: 'none',
              }
        }
      />
    </div>
  );
}

export function DomVideo({
  props,
  context,
}: {
  readonly props: HostVideoProps;
  readonly context: RenderContext;
}): React.ReactElement {
  const element = React.useRef<HTMLVideoElement | null>(null);
  const ambient = React.useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = React.useState<MediaSize>();
  const attach = React.useCallback(
    (node: HTMLVideoElement | null) => {
      element.current = node;
      assignRef(props.videoRef, node);
    },
    [props.videoRef],
  );
  const youtubeId = extractYouTubeId(props.src);
  const composed = Boolean(!youtubeId && (props.composition || props.ambilight) && props.composer);
  React.useEffect(() => {
    const video = element.current;
    const callback = props.onVisualSample;
    if (!video || !callback) return;
    const sample = createDomPixelSampler();
    const tick = () => {
      if (video.readyState < 2) return;
      const frame = sample(video);
      callback(frame);
      if (!frame) clearInterval(timer);
    };
    const timer = setInterval(tick, 250);
    tick();
    return () => clearInterval(timer);
  }, [props.src, props.onVisualSample, composed]);
  React.useEffect(() => {
    if (element.current) element.current.volume = playbackVolume(props.volume);
  }, [props.volume, composed]);
  React.useEffect(() => {
    if (!composed || !props.ambilight || !element.current || !ambient.current) return;
    return observeAmbientVideo(
      element.current,
      ambient.current,
      props.poster,
      context.viewport.reducedMotion,
    );
  }, [composed, props.ambilight, props.poster, context.viewport.reducedMotion]);
  const reportSize = (event: React.SyntheticEvent<HTMLVideoElement>) => {
    const { videoWidth: width, videoHeight: height } = event.currentTarget;
    if (width > 0 && height > 0)
      setSize((old) => (old?.width === width && old.height === height ? old : { width, height }));
  };
  const { style } = compileStyleToReactCss(props.style ?? {}, context);
  const baseStyle = mergeSurfaceStyle(style, props.surfaceTokens);
  const dataProps = collectDataAttrs(props.dataAttrs);

  if (youtubeId) {
    return (
      <DomYouTubeEmbed
        youtubeId={youtubeId}
        props={props}
        baseStyle={baseStyle}
        dataProps={dataProps}
      />
    );
  }

  const picture = (objectFit: 'cover' | 'contain' | 'fill') => (
    <video
      ref={attach}
      id={props.id}
      className={props.className}
      style={
        composed
          ? { display: 'block', width: '100%', height: '100%', objectFit }
          : { ...baseStyle, objectFit }
      }
      src={props.src}
      poster={props.poster}
      autoPlay={props.autoPlay}
      muted={props.muted}
      playsInline={props.playsInline}
      loop={props.loop}
      controls={props.controls}
      preload={props.preload}
      data-kgx-kind="video"
      {...dataProps}
      onTimeUpdate={
        props.onTimeUpdate ? (event) => props.onTimeUpdate?.(wrapVideoEvent(event)) : undefined
      }
      onPlay={props.onPlay}
      onPlaying={props.onPlaying}
      onWaiting={props.onWaiting}
      onPause={props.onPause}
      onEnded={props.onEnded}
      onLoadedMetadata={(event) => {
        reportSize(event);
        props.onLoadedMetadata?.(wrapVideoEvent(event));
      }}
      onResize={reportSize}
      onSeeked={props.onSeeked ? (event) => props.onSeeked?.(wrapVideoEvent(event)) : undefined}
      onLoadedData={(event) => {
        reportSize(event);
        props.onLoadedData?.(wrapVideoEvent(event));
      }}
      onError={props.onError ? (event) => props.onError?.(wrapVideoEvent(event)) : undefined}
    />
  );
  // The component layer supplies the composer; without one a host renders the bare picture.
  const Composer = props.composer;
  return composed && Composer ? (
    <Composer
      id={props.id}
      dataAttrs={{ ...props.dataAttrs, 'data-kgx-video-composition': true }}
      size={size}
      onPictureBounds={props.onPictureBounds}
      objectFit={props.objectFit}
      ambilight={props.ambilight}
      options={props.composition ?? {}}
      style={props.style}
      picture={picture}
      ambient={
        <canvas
          ref={ambient}
          width={64}
          height={36}
          aria-hidden
          style={{ display: 'block', width: '100%', height: '100%' }}
        />
      }
    />
  ) : (
    picture(props.objectFit ?? 'contain')
  );
}
