/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { hueWay, lchToSrgb, srgbToLch, type Srgb } from '@kgx/ir';

/** The colour that a palette leans to, in light and in dark. */
export interface SwatchTint {
  readonly light: Srgb;
  readonly dark: Srgb;
}

/** A hue goes this part of the way, and never so far that a name such as "Red" is wrong. */
const PART = 0.3;
const MOST = (11 * Math.PI) / 180;
/** From this chroma on a colour has a hue that others can lean to. */
const COLOURED = 0.1;
/** How far along the ring the turned hue is looked for, in steps of 1.2 degrees. */
const STEPS = 60;
/** The change of lightness that a turn may bring. */
const SHIFT = 0.06;
/** What gray takes on. */
const GRAY = 0.035;

/** Where a colour is on the ring from red over green and blue, from 0 to 6. */
function ringOf([r, g, b]: Srgb): number {
  const most = Math.max(r, g, b);
  const span = most - Math.min(r, g, b);
  if (span === 0) return 0;
  if (most === r) return ((g - b) / span + 6) % 6;
  return most === g ? (b - r) / span + 2 : (r - g) / span + 4;
}

/** A colour from that ring, between the same darkest and brightest part as another one. */
function onRing(ring: number, like: Srgb): Srgb {
  const least = Math.min(...like);
  const span = Math.max(...like) - least;
  const part = (from: number): number => {
    const at = (from + ring) % 6;
    return Math.round(least + span * (1 - Math.max(0, Math.min(1, at, 4 - at))));
  };
  return [part(5), part(3), part(1)];
}

/**
 * A colour that leans to another one. Only its hue turns: it stays exactly as saturated and as
 * bright, where a mixture of both would be dull. A tint that is close to gray turns it less.
 */
export function leanTo(swatch: Srgb, tint: Srgb): Srgb {
  const [own, other] = [srgbToLch(swatch), srgbToLch(tint)];
  const pull = Math.min(1, other.c / COLOURED);
  if (own.c < 0.03) return lchToSrgb({ l: own.l, c: GRAY * pull, h: other.h });
  const turn = Math.max(-MOST, Math.min(MOST, hueWay(own.h, other.h) * PART));
  if (Math.abs(pull * turn) < 0.01) return swatch;
  const wanted = own.h + pull * turn;
  const start = ringOf(swatch);
  const miss = (color: Srgb): number => Math.abs(hueWay(srgbToLch(color).h, wanted));
  let best = swatch;
  for (let step = 1; step <= STEPS; step += 1) {
    const next = onRing((start + Math.sign(turn) * step * 0.02 + 6) % 6, swatch);
    // Around pure blue a small turn is a large step into the dark.
    if (Math.abs(srgbToLch(next).l - own.l) > SHIFT) break;
    if (miss(next) < miss(best)) best = next;
  }
  return best;
}
