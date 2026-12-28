/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { ResolvedWallpaper } from '@kgx/ui';
import type { MATERIALS } from './preferences.js';

type Paint = CanvasRenderingContext2D;
type Type = (ctx: Paint, dy?: number) => void;

export interface GlassPlace {
  readonly width: number;
  readonly height: number;
  /** The surface that the wallpaper covers, and the corner of the drawing on it. */
  readonly surface: { readonly width: number; readonly height: number };
  readonly left: number;
  readonly top: number;
}

export interface GlassLook {
  readonly picture: HTMLImageElement | undefined;
  readonly fit: ResolvedWallpaper['fit'];
  readonly blur: number;
  /** How much nearer the wallpaper looks through the glass. */
  readonly lens: number;
  readonly sheet: number;
  readonly edge: number;
  readonly gleam: number;
  readonly tint: string;
  readonly light: string;
  readonly shade: string;
}

const SHEETS = { Clear: 0.62, Tinted: 0.9, Frosted: 0.86, Solid: 1 } as const;

/** How much of its own colour a material lays over the wallpaper. Without a picture it needs more. */
export const sheetOf = (
  material: (typeof MATERIALS)[number],
  opacity: number,
  picture: boolean,
): number => Math.min(1, SHEETS[material] * opacity * (picture ? 1 : 1.25));

export const fontOf = (family: string, weight: number, size: number): string =>
  `${weight} ${size}px "${family}", sans-serif`;

function layerOf(width: number, height: number, scale: number): Paint | null {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const ctx = canvas.getContext('2d');
  ctx?.scale(canvas.width / width, canvas.height / height);
  return ctx;
}

/** The part of a picture that lies under the drawing, when the picture covers the whole surface. */
export function sampleUnder(
  picture: { readonly width: number; readonly height: number },
  place: GlassPlace,
  fit: GlassLook['fit'],
  lens: number,
): { x: number; y: number; width: number; height: number } {
  const { surface } = place;
  const cover = Math.max(surface.width / picture.width, surface.height / picture.height);
  const across = fit === 'stretch' ? surface.width / picture.width : cover;
  const down = fit === 'stretch' ? surface.height / picture.height : cover;
  const width = (place.width / across) * (1 - lens);
  const height = (place.height / down) * (1 - lens);
  const middleX = place.left + place.width / 2 - surface.width / 2;
  const middleY = place.top + place.height / 2 - surface.height / 2;
  return {
    x: picture.width / 2 + middleX / across - width / 2,
    y: picture.height / 2 + middleY / down - height / 2,
    width,
    height,
  };
}

/** Lays glass in the shape of the glyphs on the canvas. */
export function cutGlyphs(ctx: Paint, type: Type, place: GlassPlace, look: GlassLook): void {
  const { width, height } = place;
  const scale = Math.max(2, globalThis.devicePixelRatio || 1);
  const body = layerOf(width, height, scale);
  if (!body) return;
  body.fillStyle = look.light;
  type(body);
  body.globalCompositeOperation = 'source-in';
  const { picture } = look;
  if (picture) {
    const from = sampleUnder(picture, place, look.fit, look.lens);
    // A small copy drawn large again is a blur in every canvas, also where `filter` is missing.
    const small = layerOf(width, height, 1 / (1 + look.blur / 3));
    if (small) {
      small.imageSmoothingQuality = 'high';
      small.drawImage(picture, from.x, from.y, from.width, from.height, 0, 0, width, height);
      body.imageSmoothingQuality = 'high';
      body.drawImage(small.canvas, 0, 0, width, height);
      body.globalCompositeOperation = 'source-atop';
    }
  }
  body.globalAlpha = look.sheet;
  body.fillStyle = look.tint;
  body.fillRect(0, 0, width, height);
  ctx.save();
  ctx.shadowColor = look.shade;
  ctx.shadowBlur = height * 0.05;
  ctx.shadowOffsetY = height * 0.01;
  ctx.drawImage(body.canvas, 0, 0, width, height);
  ctx.restore();
  // Edges that face up catch the light, and those that face down give a part of it back.
  for (const [dy, alpha] of [
    [look.edge, 1],
    [-look.edge, 0.6],
  ] as const) {
    const rim = layerOf(width, height, scale);
    if (!rim) return;
    rim.fillStyle = look.light;
    type(rim);
    rim.globalCompositeOperation = 'destination-out';
    type(rim, dy);
    ctx.save();
    ctx.globalAlpha = alpha * look.gleam;
    ctx.drawImage(rim.canvas, 0, 0, width, height);
    ctx.restore();
  }
}

/** The loaded picture, or nothing while it loads, fails, or has no place to load. */
export function usePicture(src: string | undefined): HTMLImageElement | undefined {
  const [loaded, set] = React.useState<{ src: string; image: HTMLImageElement }>();
  React.useEffect(() => {
    if (!src || typeof Image === 'undefined') return;
    const image = new Image();
    let live = true;
    image.onload = () => {
      if (live && image.width > 0) set({ src, image });
    };
    image.src = src;
    return () => {
      live = false;
    };
  }, [src]);
  return loaded && loaded.src === src ? loaded.image : undefined;
}

/** Asks for a face and changes its value once the face can be drawn. */
export function useFace(family: string, weight: number): string {
  const [ready, set] = React.useState('');
  React.useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts) return;
    let live = true;
    // The date is always semi-bold, whatever weight the digits have.
    void Promise.all(
      [weight, 600].map((w) => document.fonts.load(fontOf(family, w, 16), '0123456789:')),
    )
      .then(() => {
        if (live) set(`${family} ${weight}`);
      })
      .catch(() => {
        // A face that does not load leaves the substitute, which is drawn already.
      });
    return () => {
      live = false;
    };
  }, [family, weight]);
  return ready;
}
