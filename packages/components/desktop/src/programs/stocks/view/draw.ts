/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, type ColorValue } from '@kgx/ir';
import type { Chart } from '../market/types.js';
import { wayOf } from './parts.js';

/** What stands beside the drawing: the prices at its right, and the times under it. */
export const RIGHT = 58;
export const FOOT = 20;
const HEAD = 10;

export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly low: number;
  readonly high: number;
  readonly x: (at: number) => number;
  readonly y: (price: number) => number;
  /** The candle at a place of the drawing. */
  readonly at: (x: number) => number;
}

/** The part at the foot that belongs to the volume. */
const BARS = 0.17;

export function frameOf(chart: Chart, width: number, height: number, volume: boolean): Frame {
  const { candles, base, range, room } = chart;
  const closes = candles.map(({ close }) => close);
  const all = range === '1D' ? [...closes, base] : closes;
  const [lowest, highest] = [Math.min(...all), Math.max(...all)];
  const space = (highest - lowest || highest * 0.01 || 1) * 0.07;
  const [low, high] = [lowest - space, highest + space];
  const [wide, foot] = [width - RIGHT, height - FOOT];
  const floor = volume ? foot - (foot - HEAD) * BARS : foot;
  const last = Math.max(1, room - 1);
  return {
    width: wide,
    height: foot,
    low,
    high,
    x: (at) => (at / last) * wide,
    y: (price) => floor - ((price - low) / (high - low)) * (floor - HEAD),
    at: (x) => Math.max(0, Math.min(candles.length - 1, Math.round((x / wide) * last))),
  };
}

/** Round prices between the lowest and the highest one. */
export function stepsOf(low: number, high: number, most: number): readonly number[] {
  const rough = (high - low) / most;
  if (!(rough > 0)) return [];
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((times) => times * ten).find((one) => one >= rough) ?? ten;
  const steps: number[] = [];
  for (let at = Math.ceil(low / step); at * step <= high; at += 1) steps.push(at * step);
  return steps;
}

export interface Mark {
  readonly at: number;
  readonly words: string;
}
/** When the candles begin, also those of today that are still to come. */
function timesOf({ candles, room, range }: Chart): readonly number[] {
  const times = candles.map(({ at }) => at);
  const [first, second] = times;
  const last = times.at(-1);
  if (range !== '1D' || first === undefined || second === undefined || last === undefined)
    return times;
  const more = Array.from(
    { length: Math.max(0, room - times.length) },
    (_, step) => last + (step + 1) * (second - first),
  );
  return [...times, ...more];
}

/** Where another hour, day, month or year begins, and as many of them as there is room for. */
export function marksOf(
  chart: Chart,
  part: (at: number) => string,
  words: (at: number) => string,
  most: number,
): readonly Mark[] {
  let before: string | null = null;
  const all = timesOf(chart).flatMap((at, index) => {
    const now = part(at);
    const begins = before !== null && now !== before;
    before = now;
    return begins ? [{ at: index, words: words(at) }] : [];
  });
  const every = Math.max(1, Math.ceil(all.length / Math.max(1, most)));
  return all.filter((_, index) => index % every === 0);
}

export interface Paint {
  readonly chart: Chart;
  readonly frame: Frame;
  readonly marks: readonly Mark[];
  readonly prices: readonly { readonly price: number; readonly words: string }[];
  readonly volume: boolean;
  readonly css: (color: ColorValue) => string;
  /** The candle under the hand. */
  readonly held: number | null;
}

const FONT = '11px Inter, system-ui, sans-serif';

export function paintChart(ctx: CanvasRenderingContext2D, paint: Paint): void {
  const { chart, frame, marks, prices, volume, css, held } = paint;
  const { candles, base, range } = chart;
  const last = candles.at(-1);
  if (!last) return;
  const { x, y, width, height } = frame;
  const seen = held === null ? last : (candles[held] ?? last);
  const color = wayOf(seen.close - base);
  const straight = (x1: number, y1: number, x2: number, y2: number): void => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };

  ctx.lineWidth = 1;
  ctx.strokeStyle = css(colorToken('textPrimary', 0.09));
  ctx.fillStyle = css(colorToken('textMuted'));
  ctx.font = FONT;
  ctx.textBaseline = 'middle';
  for (const { price, words } of prices) {
    straight(0, Math.round(y(price)) + 0.5, width, Math.round(y(price)) + 0.5);
    ctx.fillText(words, width + 8, y(price));
  }
  for (const { at, words } of marks) {
    const place = Math.round(x(at)) + 0.5;
    straight(place, 0, place, height + 5);
    if (place + ctx.measureText(words).width + 5 < width)
      ctx.fillText(words, place + 5, height + 11);
  }
  straight(0, height + 0.5, width, height + 0.5);

  if (volume) {
    const most = Math.max(1, ...candles.map((one) => one.volume));
    const thick = Math.max(1, Math.min(7, (width / Math.max(1, chart.room)) * 0.62));
    ctx.fillStyle = css(colorToken('textPrimary', 0.16));
    candles.forEach((one, at) => {
      const tall = (one.volume / most) * (height * BARS * 0.86);
      ctx.fillRect(x(at) - thick / 2, height - tall, thick, tall);
    });
  }

  const path = (to: number): void => {
    ctx.beginPath();
    for (let at = 0; at <= to; at += 1) {
      const one = candles[at];
      if (!one) continue;
      if (at === 0) ctx.moveTo(x(0), y(one.close));
      else ctx.lineTo(x(at), y(one.close));
    }
  };
  const end = held ?? candles.length - 1;
  if (held !== null) {
    // What comes after the hand is there, but faint.
    path(candles.length - 1);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = css(colorToken('textPrimary', 0.24));
    ctx.stroke();
  }
  path(end);
  ctx.lineTo(x(end), height);
  ctx.lineTo(0, height);
  ctx.closePath();
  const shade = ctx.createLinearGradient(0, HEAD, 0, height);
  shade.addColorStop(0, css(colorToken(color, 0.34)));
  shade.addColorStop(1, css(colorToken(color, 0.02)));
  ctx.fillStyle = shade;
  ctx.fill();
  path(end);
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = css(colorToken(color));
  ctx.stroke();

  if (range === '1D') {
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = css(colorToken('textPrimary', 0.4));
    straight(0, y(base), width, y(base));
    ctx.setLineDash([]);
  }
  const spot = [x(end), y(seen.close)] as const;
  if (held !== null) {
    ctx.lineWidth = 1;
    ctx.strokeStyle = css(colorToken('textPrimary', 0.5));
    straight(spot[0], 0, spot[0], height);
  }
  ctx.beginPath();
  ctx.arc(spot[0], spot[1], 4, 0, Math.PI * 2);
  ctx.fillStyle = css(colorToken(color));
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = css(colorToken('surface'));
  ctx.stroke();
}
