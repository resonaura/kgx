/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { framesOf, type CanvasFrames } from '../../capture/frames.js';
import type {
  PixelArea,
  ScreenPicture,
  ScreenPoint,
  ScreenPort,
  ScreenState,
} from '../../core/screen/port.js';
import { createValue } from '../../core/value.js';
import { phrase, type Said } from '../../locale/phrase.js';
import { screenPicker } from '../../programs/colorsync/index.js';

declare global {
  interface DisplayMediaStreamOptions {
    /** Browsers of the Chromium family offer this tab first. */
    readonly preferCurrentTab?: boolean;
  }
}

/** The engine draws all of the desktop into one canvas; only as DOM the desktop has elements. */
function engineCanvas(): HTMLCanvasElement | null {
  if (document.querySelector('[data-kgx-kind], [data-kind]')) return null;
  for (const canvas of document.querySelectorAll('canvas')) {
    const { width, height } = canvas.getBoundingClientRect();
    if (width >= window.innerWidth * 0.95 && height >= window.innerHeight * 0.95) return canvas;
  }
  return null;
}

/** The person said no, which is no fault. */
const isRefusal = (error: unknown): boolean =>
  error instanceof DOMException &&
  (error.name === 'NotAllowedError' || error.name === 'AbortError');

interface Source {
  readonly picture: HTMLCanvasElement | HTMLVideoElement;
  readonly width: number;
  readonly height: number;
}

/**
 * The page as a screen. What the engine draws is read out of its canvas. Where the desktop is made
 * of elements no script may read their pixels, so that the browser asks the person to share the tab.
 */
export function pageScreen(): ScreenPort {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    const value = createValue<ScreenState>({
      access: 'closed',
      width: 1440,
      height: 900,
      scale: 1,
      space: 'srgb',
    });
    return {
      state: value.state,
      subscribe: value.subscribe,
      read: async () => null,
      pointer: () => null,
      release: () => undefined,
    };
  }
  const space = window.matchMedia('(color-gamut: p3)').matches ? 'p3' : 'srgb';
  const reader = document.createElement('canvas');
  const ctx = reader.getContext('2d', {
    willReadFrequently: true,
    colorSpace: space === 'p3' ? 'display-p3' : 'srgb',
  });
  const pick = screenPicker();
  const canShare = typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  /** The tab that the person shares. */
  let video: HTMLVideoElement | null = null;
  let frames: CanvasFrames | null = null;
  let at: ScreenPoint | null = null;

  const source = (): Source | null => {
    if (video) return { picture: video, width: video.videoWidth, height: video.videoHeight };
    const canvas = engineCanvas();
    if (!canvas) return null;
    return { picture: frames?.video ?? canvas, width: canvas.width, height: canvas.height };
  };
  const look = (trouble?: Said): ScreenState => {
    const seen = source();
    const width = seen?.width ?? Math.round(window.innerWidth * window.devicePixelRatio);
    return {
      access: seen ? 'open' : canShare ? 'ask' : 'closed',
      width,
      height: seen?.height ?? Math.round(window.innerHeight * window.devicePixelRatio),
      scale: width / Math.max(1, window.innerWidth),
      space,
      ...(trouble === undefined ? {} : { trouble }),
    };
  };
  const value = createValue<ScreenState>(look());
  /** The same object while nothing changes, so that nobody draws again for it. */
  const tell = (trouble?: Said): void =>
    value.set((was) => {
      const next = look(trouble);
      return JSON.stringify(next) === JSON.stringify(was) ? was : next;
    });
  const over = (): void => {
    const stream = video?.srcObject;
    if (stream instanceof MediaStream) for (const track of stream.getTracks()) track.stop();
    video = null;
    frames?.stop();
    frames = null;
    tell();
  };

  // Every program of the page may stop an event, and the meter has to know of all of them.
  const follow = ({ clientX, clientY }: PointerEvent): void => {
    at = { x: clientX, y: clientY };
  };
  window.addEventListener('pointermove', follow, { capture: true, passive: true });
  window.addEventListener('pointerdown', follow, { capture: true, passive: true });

  const copy = (
    area: PixelArea,
    { width, height }: { readonly width: number; readonly height: number } = area,
  ): ScreenPicture | null => {
    const seen = source();
    if (!ctx || !seen || seen.width === 0) return null;
    const { x, y } = area;
    const [sx, sy] = [width / area.width, height / area.height];
    if (reader.width !== width || reader.height !== height) {
      reader.width = width;
      reader.height = height;
    }
    ctx.clearRect(0, 0, width, height);
    // Only what lies on the screen: a browser may stretch what does not.
    const left = Math.max(0, x);
    const top = Math.max(0, y);
    const right = Math.min(seen.width, x + area.width);
    const bottom = Math.min(seen.height, y + area.height);
    if (right > left && bottom > top) {
      const [w, h] = [right - left, bottom - top];
      const [to, at] = [(left - x) * sx, (top - y) * sy];
      ctx.drawImage(seen.picture, left, top, w, h, to, at, w * sx, h * sy);
    }
    return { width, height, pixels: ctx.getImageData(0, 0, width, height).data };
  };

  return {
    state: value.state,
    subscribe: value.subscribe,
    read: async (area, size) => {
      tell(value.state().trouble);
      const canvas = video ? null : engineCanvas();
      if (canvas && !frames) frames = framesOf(canvas);
      const started = frames;
      await started?.ready();
      // It may have been released meanwhile.
      return started === frames ? copy(area, size) : null;
    },
    pointer: () => {
      if (!at) return null;
      const { scale } = value.state();
      return { x: Math.floor(at.x * scale), y: Math.floor(at.y * scale) };
    },
    ...(canShare
      ? {
          allow: async () => {
            if (source()) return tell();
            let stream: MediaStream;
            try {
              stream = await navigator.mediaDevices.getDisplayMedia({
                video: true,
                audio: false,
                preferCurrentTab: true,
              });
            } catch (error) {
              if (!isRefusal(error)) throw error;
              return tell(phrase('The screen is not shared.'));
            }
            const [track] = stream.getVideoTracks();
            const made = document.createElement('video');
            made.muted = true;
            made.srcObject = stream;
            await made.play();
            const shape = made.videoWidth / Math.max(1, made.videoHeight);
            const own = window.innerWidth / Math.max(1, window.innerHeight);
            // The place of the pointer is known only within this tab.
            if (
              track?.getSettings().displaySurface !== 'browser' ||
              Math.abs(shape / own - 1) > 0.02
            ) {
              for (const one of stream.getTracks()) one.stop();
              return tell(phrase('Choose the tab of this desktop.'));
            }
            track.addEventListener('ended', over);
            video = made;
            tell();
          },
        }
      : {}),
    release: over,
    ...(pick ? { pick } : {}),
  };
}

/** The same screen for several programs: it is let go when none of them looks any more. */
export function sharedScreen(port: ScreenPort): () => ScreenPort {
  const looking = new Set<object>();
  return () => {
    const me = {};
    const { allow } = port;
    return {
      ...port,
      read: (...what) => {
        looking.add(me);
        return port.read(...what);
      },
      ...(allow
        ? {
            allow: () => {
              looking.add(me);
              return allow();
            },
          }
        : {}),
      release: () => {
        looking.delete(me);
        if (looking.size === 0) port.release();
      },
    };
  };
}
