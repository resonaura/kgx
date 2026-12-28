/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { coverCrop } from '../privacy/browser/camfx-render.js';
import { presentCanvas } from '../programs/media/types.js';

/** getUserMedia cannot be cancelled. A late permission grant must close its tracks too. */
export async function withCamera<T>(
  signal: AbortSignal,
  run: (stream: MediaStream, stop: AbortSignal, seen: () => void) => Promise<T>,
  device?: string,
  timeout: number | { absenceMs: number } | null = 9000,
  media: Pick<MediaDevices, 'getUserMedia'> = navigator.mediaDevices,
): Promise<T> {
  const lifetime = new AbortController();
  const close = () => lifetime.abort();
  signal.throwIfAborted();
  signal.addEventListener('abort', close, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Permission and model loading are outside the absence window. Setup is user-paced.
  const seen = () => {
    if (timeout === null || lifetime.signal.aborted) return;
    clearTimeout(timer);
    timer = setTimeout(close, typeof timeout === 'number' ? timeout : timeout.absenceMs);
  };
  let stream: MediaStream | undefined;
  const stopped = new Promise<never>((_, reject) => {
    lifetime.signal.addEventListener(
      'abort',
      () => reject(new DOMException('Camera closed', 'AbortError')),
      { once: true },
    );
  });
  const release = (source: MediaStream) => {
    for (const track of source.getTracks()) track.stop();
  };
  try {
    const open = media
      .getUserMedia({
        video: device ? { deviceId: { exact: device } } : { facingMode: 'user' },
        audio: false,
      })
      .catch((error: unknown) => {
        if (
          device &&
          error instanceof DOMException &&
          (error.name === 'OverconstrainedError' || error.name === 'NotFoundError')
        ) {
          return media.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        }
        throw error;
      })
      .then((source) => {
        if (lifetime.signal.aborted) {
          release(source);
          lifetime.signal.throwIfAborted();
        }
        stream = source;
        return source;
      });
    const source = await Promise.race([open, stopped]);
    lifetime.signal.throwIfAborted();
    if (typeof timeout === 'number') seen();
    return await Promise.race([run(source, lifetime.signal, seen), stopped]);
  } finally {
    signal.removeEventListener('abort', close);
    clearTimeout(timer);
    close();
    if (stream) release(stream);
  }
}

export function crop(
  source: HTMLImageElement | HTMLVideoElement,
  zoom: number,
  x: number,
  y: number,
) {
  const w = 'videoWidth' in source ? source.videoWidth : source.naturalWidth;
  const h = 'videoHeight' in source ? source.videoHeight : source.naturalHeight;
  if (!w || !h) throw new Error('No picture available');
  const size = Math.min(w, h) / zoom;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image editing is unavailable.');
  ctx.drawImage(source, (w - size) * x, (h - size) * y, size, size, 0, 0, 256, 256);
  return canvas.toDataURL('image/jpeg', 0.9);
}

export async function photo(signal: AbortSignal) {
  return withCamera(signal, async (stream, stop) => {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    try {
      await video.play();
      stop.throwIfAborted();
      return crop(video, 1, 0.5, 0.5);
    } finally {
      video.pause();
      video.srcObject = null;
    }
  });
}

/** Shows a playing video on a canvas that the renderer made, filling it, until it is stopped. */
export function showVideo(canvas: HTMLCanvasElement, video: HTMLVideoElement): () => void {
  const context = canvas.getContext('2d');
  if (!context) return () => undefined;
  let frame = 0;
  let shown = -1;
  const draw = () => {
    frame = requestAnimationFrame(draw);
    if (video.readyState < 2 || video.currentTime === shown) return;
    shown = video.currentTime;
    const { width, height } = canvas;
    const { sx, sy, sw, sh } = coverCrop(video.videoWidth, video.videoHeight, width, height);
    context.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
    presentCanvas(canvas);
  };
  frame = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(frame);
}
