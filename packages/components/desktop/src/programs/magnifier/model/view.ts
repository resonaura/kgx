/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PixelArea } from '../../../core/screen/port.js';

export const NEAREST = 15;

export interface Aim {
  /** 1 shows all of the picture. */
  readonly zoom: number;
  /** The middle of what is seen, from 0 to 1 across the picture as it is turned. */
  readonly x: number;
  readonly y: number;
  /** Quarters, clockwise. */
  readonly turns: number;
}
export const FIRST_AIM: Aim = { zoom: 1, x: 0.5, y: 0.5, turns: 0 };

export interface Size {
  readonly width: number;
  readonly height: number;
}
export interface Seen {
  /** What is read, in the pixels of the picture before it is turned. */
  readonly area: PixelArea;
  /** Its size on the stage, once it is turned, and where it lies there. */
  readonly on: PixelArea;
  readonly aim: Aim;
}

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

export const turnedSize = ({ width, height }: Size, turns: number): Size =>
  turns % 2 === 0 ? { width, height } : { width: height, height: width };

/** What of a picture is seen on a stage. The middle is held so that nothing beyond an edge shows. */
export function seenOf(picture: Size, stage: Size, aim: Aim): Seen {
  const { width: w, height: h } = turnedSize(picture, aim.turns);
  const zoom = clamp(aim.zoom, 1, NEAREST);
  const scale = Math.min(stage.width / w, stage.height / h) * zoom;
  const [width, height] = [Math.min(w, stage.width / scale), Math.min(h, stage.height / scale)];
  const x = clamp(aim.x * w, width / 2, w - width / 2);
  const y = clamp(aim.y * h, height / 2, h - height / 2);
  const [left, top] = [x - width / 2, y - height / 2];
  const area =
    aim.turns === 0
      ? { x: left, y: top, width, height }
      : aim.turns === 1
        ? { x: top, y: w - left - width, width: height, height: width }
        : aim.turns === 2
          ? { x: w - left - width, y: h - top - height, width, height }
          : { x: h - top - height, y: left, width: height, height: width };
  const on = { width: Math.round(width * scale), height: Math.round(height * scale) };
  return {
    area,
    on: {
      ...on,
      x: Math.round((stage.width - on.width) / 2),
      y: Math.round((stage.height - on.height) / 2),
    },
    aim: { ...aim, zoom, x: x / w, y: y / h },
  };
}

/** Moves the picture by points of the stage. */
export function moved(picture: Size, stage: Size, aim: Aim, dx: number, dy: number): Aim {
  const { width, height } = turnedSize(picture, aim.turns);
  const scale = Math.min(stage.width / width, stage.height / height) * aim.zoom;
  const next = { ...aim, x: aim.x - dx / (width * scale), y: aim.y - dy / (height * scale) };
  return seenOf(picture, stage, next).aim;
}

/** Comes nearer, or goes away, while what is below `at` stays there. */
export function zoomed(
  picture: Size,
  stage: Size,
  aim: Aim,
  zoom: number,
  at = { x: stage.width / 2, y: stage.height / 2 },
): Aim {
  const next = clamp(zoom, 1, NEAREST);
  const { width, height } = turnedSize(picture, aim.turns);
  const fit = Math.min(stage.width / width, stage.height / height);
  const [from, to] = [fit * aim.zoom, fit * next];
  const [ox, oy] = [at.x - stage.width / 2, at.y - stage.height / 2];
  return seenOf(picture, stage, {
    ...aim,
    zoom: next,
    x: aim.x + (ox / from - ox / to) / width,
    y: aim.y + (oy / from - oy / to) / height,
  }).aim;
}

/** A slider that goes as evenly from 1 to 2 as from 7 to 14. */
export const zoomOfSlider = (value: number): number => NEAREST ** value;
export const sliderOfZoom = (zoom: number): number => Math.log(zoom) / Math.log(NEAREST);
