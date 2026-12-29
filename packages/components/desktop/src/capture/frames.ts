/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What a canvas shows, as long as somebody looks at it. */
export interface CanvasFrames {
  /** Its newest picture, once there is one. */
  readonly video: HTMLVideoElement;
  readonly ready: () => Promise<void>;
  readonly stop: () => void;
}

/** How long the first picture may take. */
const PATIENCE = 3000;

/**
 * The pictures that a canvas presents. One of WebGPU has nothing to read out of itself once its
 * frame is over, but a stream of it keeps the last one.
 */
export function framesOf(canvas: HTMLCanvasElement, rate = 20): CanvasFrames {
  const stream = canvas.captureStream(rate);
  const video = document.createElement('video');
  video.muted = true;
  video.srcObject = stream;
  const first = new Promise<void>((resolve, reject) => {
    const wait = setTimeout(() => reject(new Error('The canvas shows nothing.')), PATIENCE);
    video.addEventListener(
      'loadeddata',
      () => {
        clearTimeout(wait);
        resolve();
      },
      { once: true },
    );
  });
  const played = video.play();
  return {
    video,
    ready: async () => {
      await Promise.all([played, first]);
    },
    stop: () => {
      for (const track of stream.getTracks()) track.stop();
      video.srcObject = null;
    },
  };
}
