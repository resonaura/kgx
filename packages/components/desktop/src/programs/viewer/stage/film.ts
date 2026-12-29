/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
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
  const videoElRef = React.useRef<HTMLVideoElement | null>(null);

  React.useEffect(() => {
    if (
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
    video.src = url;
    video.playsInline = true;
    video.loop = state.loop;
    video.muted = state.muted;
    video.volume = state.volume;
    video.playbackRate = state.rate;
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration)) session.set({ duration: video.duration });
      if (state.playing) void video.play().catch(() => undefined);
    };
    videoElRef.current = video;
    return () => {
      video.pause();
      video.src = '';
      URL.revokeObjectURL(url);
      videoElRef.current = null;
    };
  }, [state.kind, state.clip, state.videoBytes, state.name, session]);

  React.useEffect(() => {
    const video = videoElRef.current;
    if (!video) return;
    video.muted = state.muted;
    video.volume = state.volume;
    video.loop = state.loop;
    video.playbackRate = state.rate;
    if (state.playing) void video.play().catch(() => undefined);
    else video.pause();
  }, [state.playing, state.muted, state.volume, state.loop, state.rate]);

  const videoStateRef = React.useRef(state);
  videoStateRef.current = state;
  React.useEffect(() => {
    if (state.kind !== 'video') return undefined;
    let raf = 0;
    let lastTs = performance.now();
    let frameCounter = 0;
    let localTime = videoStateRef.current.time;
    const step = (now: number): void => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const cur = videoStateRef.current;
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
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [state.kind, displayW, displayH, session]);

  return (time) => {
    session.set({ time });
    if (videoElRef.current) videoElRef.current.currentTime = time;
  };
}
