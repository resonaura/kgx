/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { useMovie } from './movie.js';
import { renderClipFrame } from '../../media/clips.js';
import { asCanvasLike, mimeOf, presentCanvas } from '../../media/types.js';
import { gradeImagePixels } from '../image-ops.js';
import { isGraded } from '../presets.js';
import type { ViewerSession, ViewerState } from '../session.js';

/** Plays a film on the canvas, with its colours changed in every frame. Gives the way to a moment. */
export function useFilm(
  session: ViewerSession,
  state: ViewerState,
  canvasRef: React.RefObject<unknown>,
  displayW: number,
  displayH: number,
): (time: number) => void {
  const { native, seek } = useMovie(session, state, canvasRef);
  const seekTime = React.useRef<number | null>(null);
  const videoElRef = React.useRef<HTMLVideoElement | null>(null);

  React.useEffect(() => {
    if (
      native ||
      state.kind !== 'video' ||
      state.clip ||
      !state.videoBytes ||
      typeof document === 'undefined'
    ) {
      videoElRef.current = null;
      return undefined;
    }
    const safe = new Uint8Array(state.videoBytes.byteLength);
    safe.set(state.videoBytes);
    const url = URL.createObjectURL(new Blob([safe], { type: mimeOf(state.name) }));
    const video = document.createElement('video');
    video.onerror = () =>
      session.set({ playing: false, error: 'This video could not be decoded.' });
    video.onended = () => session.set({ playing: false, time: video.duration });
    video.src = url;
    video.playsInline = true;
    video.loop = state.loop;
    video.muted = state.muted;
    video.volume = state.volume;
    video.playbackRate = state.rate;
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration)) {
        session.set({
          duration: video.duration,
          videoSize: { width: video.videoWidth, height: video.videoHeight },
        });
        video.currentTime = Math.min(video.duration, session.state().time);
      }
      if (session.state().playing)
        void video.play().catch(() => {
          if (videoElRef.current === video) session.set({ playing: false });
        });
    };
    videoElRef.current = video;
    return () => {
      video.onended = video.onerror = video.onloadedmetadata = null;
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      videoElRef.current = null;
    };
  }, [native, state.kind, state.clip, state.videoBytes, state.name, session]);

  React.useEffect(() => {
    const video = videoElRef.current;
    if (!video) return;
    video.muted = state.muted;
    video.volume = state.volume;
    video.loop = state.loop;
    video.playbackRate = state.rate;
    if (state.playing && video.readyState >= 1)
      void video.play().catch(() => {
        if (videoElRef.current === video) session.set({ playing: false });
      });
    else if (!state.playing) video.pause();
  }, [state.playing, state.muted, state.volume, state.loop, state.rate]);

  const videoStateRef = React.useRef(state);
  videoStateRef.current = state;
  React.useEffect(() => {
    if (native || state.kind !== 'video' || (!state.clip && !state.videoBytes)) return undefined;
    const video = videoElRef.current;
    let raf = 0;
    let decoded: number | undefined;
    const cancel = (): void => {
      cancelAnimationFrame(raf);
      if (decoded !== undefined) video?.cancelVideoFrameCallback(decoded);
      decoded = undefined;
    };
    let lastTs = performance.now();
    let frameCounter = 0;
    let localTime = videoStateRef.current.time;
    const step = (now: number): void => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const cur = videoStateRef.current;
      if (seekTime.current !== null) {
        localTime = seekTime.current;
        seekTime.current = null;
      }
      const canvas = asCanvasLike(canvasRef.current);
      if (canvas) {
        if (canvas.width !== displayW) canvas.width = displayW;
        if (canvas.height !== displayH) canvas.height = displayH;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          if (cur.clip) {
            if (cur.playing) {
              localTime += dt * cur.rate;
              if (localTime >= cur.clip.duration) {
                if (cur.loop) localTime %= cur.clip.duration;
                else {
                  localTime = cur.clip.duration;
                  session.set({ playing: false, time: localTime });
                }
              }
              if (frameCounter % 6 === 0) session.set({ time: localTime });
            } else {
              localTime = cur.time;
            }
            renderClipFrame(ctx, cur.clip, localTime, displayW, displayH);
          } else if (videoElRef.current && videoElRef.current.readyState >= 2) {
            ctx.drawImage(videoElRef.current, 0, 0, displayW, displayH);
            if (frameCounter % 6 === 0) session.set({ time: videoElRef.current.currentTime });
          }
          if (isGraded(cur.photoEdit)) {
            const frameData = ctx.getImageData(0, 0, displayW, displayH);
            const graded = gradeImagePixels(
              frameData.data,
              displayW,
              displayH,
              cur.photoEdit,
              cur.playing ? frameCounter : 0,
            );
            frameData.data.set(graded.pixels);
            ctx.putImageData(frameData, 0, 0);
          }
          presentCanvas(canvas);
        }
      }
      frameCounter += 1;
      if (!cur.playing) return;
      if (video && typeof video.requestVideoFrameCallback === 'function')
        decoded = video.requestVideoFrameCallback(step);
      else raf = requestAnimationFrame(step);
    };
    const paint = (): void => {
      cancel();
      raf = requestAnimationFrame(step);
    };
    video?.addEventListener('seeked', paint);
    video?.addEventListener('loadeddata', paint);
    paint();
    return () => {
      video?.removeEventListener('seeked', paint);
      video?.removeEventListener('loadeddata', paint);
      cancel();
    };
  }, [
    native,
    state.kind,
    state.videoBytes,
    state.clip,
    state.playing,
    state.playing ? null : state.time,
    state.photoEdit,
    displayW,
    displayH,
    session,
  ]);

  return (time) => {
    session.set({ time });
    if (native) seek();
    else if (state.clip) seekTime.current = time;
    if (videoElRef.current) videoElRef.current.currentTime = time;
  };
}
