/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHash } from 'node:crypto';
import type { Source } from './sources.ts';

export const TILE = 96;

interface Layers {
  readonly bodySize: number;
  readonly layout: string;
  readonly segmented: boolean;
  readonly defaultRgba: Uint8ClampedArray;
  readonly darkRgba: Uint8ClampedArray;
  readonly clearSemanticRgba: Uint8Array;
  readonly tintedSemanticRgba: Uint8Array;
}

/** What Haus and KGX both offer: the engine or the worker behind the same two calls. */
export interface Engine {
  base(source: Source, premultiplied: Uint8Array): Promise<Layers> | Layers;
  composite(
    semantic: Uint8Array,
    options: {
      appearance: 'clear' | 'tinted';
      variation: 'light' | 'dark';
      tintHex: string;
      tileFraction: number;
    },
  ): Promise<Uint8ClampedArray> | Uint8ClampedArray;
}

export type Planes = Readonly<Record<string, Uint8Array | Uint8ClampedArray>>;

export function premultiply(rgba: Uint8Array): Uint8Array {
  const out = new Uint8Array(rgba);
  for (let i = 0; i < out.length; i += 4) {
    for (let c = 0; c < 3; c += 1) out[i + c] = Math.round((out[i + c] * out[i + 3]) / 255);
  }
  return out;
}

/** Every plane an icon gives: the four layers that are kept and the four looks made of them. */
export async function draw(engine: Engine, source: Source): Promise<[string, Planes]> {
  const layers = await engine.base(source, premultiply(source.rgba));
  const tileFraction = layers.bodySize / TILE;
  const planes: Record<string, Uint8Array | Uint8ClampedArray> = {
    default: layers.defaultRgba,
    dark: layers.darkRgba,
    clear: layers.clearSemanticRgba,
    tinted: layers.tintedSemanticRgba,
  };
  for (const appearance of ['clear', 'tinted'] as const) {
    for (const variation of ['light', 'dark'] as const) {
      planes[`${appearance}-${variation}`] = await engine.composite(
        appearance === 'clear' ? layers.clearSemanticRgba : layers.tintedSemanticRgba,
        { appearance, variation, tintHex: '#bf5af2', tileFraction },
      );
    }
  }
  return [`${layers.layout} ${layers.segmented} ${layers.bodySize}`, planes];
}

export const hash = (bytes: Uint8Array | Uint8ClampedArray): string =>
  createHash('sha256').update(bytes).digest('hex');
