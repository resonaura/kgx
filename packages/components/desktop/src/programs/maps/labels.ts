/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { TileFeature, VectorTile } from './mvt.js';
import type { MapPalette } from './palette.js';
import type { TilePlace } from './source.js';

type Ink = 'ink' | 'dim' | 'waterInk' | 'parkInk' | 'shopInk' | 'foodInk' | 'careInk';
type MoreInk = Ink | 'schoolInk' | 'transitInk';
type Sign = 'food' | 'shop' | 'care' | 'school' | 'transit' | 'park' | 'place';

export interface MapLabel {
  readonly text: string;
  /** Where it stands, or the line it follows, as parts of the whole world. */
  readonly line: Float64Array;
  readonly size: number;
  readonly weight: number;
  readonly ink: MoreInk;
  readonly order: number;
  readonly sign?: Sign;
  readonly caps?: boolean;
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const FONT = 'Inter, system-ui, -apple-system, sans-serif';
const MAX_NAME = 34;

const nameOf = (one: TileFeature, language: string): string => {
  const own = one.fields[`name:${language}`] ?? one.fields.name;
  return typeof own === 'string' && own.length <= MAX_NAME ? own : '';
};

const TOWNS: Readonly<Record<string, readonly [from: number, to: number, size: number]>> = {
  country: [2, 6, 13],
  state: [5, 8, 11.5],
  city: [5, 14, 15],
  town: [9, 15, 13],
  village: [11, 16, 12],
  suburb: [12, 16, 11.5],
  quarter: [13, 17, 11],
  neighbourhood: [14, 17, 10.5],
};

const SIGNS: Readonly<Record<string, readonly [sign: Sign, ink: MoreInk, from: number]>> = {
  hospital: ['care', 'careInk', 14],
  pharmacy: ['care', 'careInk', 17],
  railway: ['transit', 'transitInk', 13],
  ferry_terminal: ['transit', 'transitInk', 14],
  airport: ['transit', 'transitInk', 11],
  college: ['school', 'schoolInk', 15],
  school: ['school', 'schoolInk', 15.5],
  library: ['school', 'schoolInk', 16],
  park: ['park', 'parkInk', 14],
  golf: ['park', 'parkInk', 14],
  zoo: ['park', 'parkInk', 14],
  stadium: ['park', 'parkInk', 14],
  attraction: ['place', 'shopInk', 15.5],
  museum: ['place', 'shopInk', 15],
  lodging: ['place', 'shopInk', 16.5],
  shop: ['shop', 'shopInk', 16.5],
  grocery: ['shop', 'shopInk', 16],
  restaurant: ['food', 'foodInk', 16.5],
  cafe: ['food', 'foodInk', 16.5],
  fast_food: ['food', 'foodInk', 17],
  bar: ['food', 'foodInk', 17],
};

/** Names of one tile that belong to this zoom, not yet placed. */
export function labelsOf(
  tile: VectorTile,
  place: TilePlace,
  zoom: number,
  language: string,
): readonly MapLabel[] {
  const all: MapLabel[] = [];
  const count = 2 ** place.z;
  const each = (layer: string, take: (one: TileFeature, line: Float64Array) => void): void => {
    const found = tile.get(layer);
    if (!found) return;
    for (const one of found.features) {
      const part = one.parts.reduce<Int16Array | undefined>(
        (best, next) => (best === undefined || next.length > best.length ? next : best),
        undefined,
      );
      if (part === undefined || one.kind === 'area') continue;
      const x = part[0] ?? 0;
      const y = part[1] ?? 0;
      // A neighbour draws what lies past the edge.
      if (one.kind === 'point' && (x < 0 || y < 0 || x >= found.extent || y >= found.extent))
        continue;
      const line = new Float64Array(part.length);
      for (let at = 0; at < part.length; at += 1)
        line[at] = ((at % 2 ? place.y : place.x) + (part[at] ?? 0) / found.extent) / count;
      take(one, line);
    }
  };
  each('place', (one, line) => {
    const look = TOWNS[String(one.fields.class)];
    const text = nameOf(one, language);
    if (!look || !text || zoom < look[0] || zoom > look[1]) return;
    const rank = Number(one.fields.rank ?? 10);
    const small = look[2] < 12;
    all.push({
      text,
      line,
      size: look[2] + (look[2] === 15 && rank <= 4 ? 2 : 0),
      weight: small ? 500 : 600,
      ink: small ? 'dim' : 'ink',
      order: look[0] * 10 + rank,
    });
  });
  each('water_name', (one, line) => {
    const text = nameOf(one, language);
    const big = ['ocean', 'sea', 'bay', 'strait'].includes(String(one.fields.class));
    if (text && zoom >= (big ? 9 : 13))
      all.push({ text, line, size: 11.5, weight: 500, ink: 'waterInk', order: 125 });
  });
  each('transportation_name', (one, line) => {
    const kind = String(one.fields.class);
    const text = nameOf(one, language);
    const from =
      { motorway: 11, trunk: 12, primary: 13, secondary: 14, tertiary: 14.5, minor: 15.5 }[kind] ??
      99;
    if (one.kind !== 'line' || !text || zoom < from) return;
    all.push({ text, line, size: 10.5, weight: 500, ink: 'dim', order: 200 + from });
  });
  each('poi', (one, line) => {
    const kind = String(one.fields.class);
    const look = SIGNS[kind];
    const text = nameOf(one, language);
    const rank = Number(one.fields.rank ?? 50);
    if (!look || !text || zoom < look[2] || rank > 4 + 9 * (zoom - 13)) return;
    all.push({
      text,
      line,
      size: 10.5,
      weight: 600,
      ink: look[1],
      sign: look[0],
      order: 160 + look[2] + rank,
    });
  });
  return all;
}

const widths = new Map<string, number>();
function widthOf(ctx: CanvasRenderingContext2D, font: string, text: string): number {
  const key = `${font}|${text}`;
  let width = widths.get(key);
  if (width === undefined) {
    if (widths.size > 4000) widths.clear();
    width = ctx.measureText(text).width;
    widths.set(key, width);
  }
  return width;
}

function drawSign(ctx: CanvasRenderingContext2D, sign: Sign, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);
  ctx.beginPath();
  if (sign === 'care') {
    ctx.moveTo(0, -3.2);
    ctx.lineTo(0, 3.2);
    ctx.moveTo(-3.2, 0);
    ctx.lineTo(3.2, 0);
    ctx.lineWidth = 2;
  } else if (sign === 'food') {
    ctx.moveTo(-2.4, -3.2);
    ctx.lineTo(-2.4, 3.4);
    ctx.moveTo(-3.6, -3.2);
    ctx.lineTo(-3.6, -1.4);
    ctx.lineTo(-1.2, -1.4);
    ctx.lineTo(-1.2, -3.2);
    ctx.moveTo(2, 3.4);
    ctx.lineTo(2, -3.2);
    ctx.quadraticCurveTo(3.8, -1.4, 2.1, 0.6);
  } else if (sign === 'shop') {
    ctx.roundRect(-3, -1.4, 6, 4.8, 1);
    ctx.moveTo(-1.5, -1.4);
    ctx.quadraticCurveTo(-1.4, -3.8, 0, -3.8);
    ctx.quadraticCurveTo(1.4, -3.8, 1.5, -1.4);
  } else if (sign === 'school') {
    ctx.moveTo(-4, -1);
    ctx.lineTo(0, -3);
    ctx.lineTo(4, -1);
    ctx.lineTo(0, 1);
    ctx.closePath();
    ctx.moveTo(-2.3, 0.2);
    ctx.lineTo(-2.3, 2.2);
    ctx.quadraticCurveTo(0, 3.8, 2.3, 2.2);
    ctx.lineTo(2.3, 0.2);
  } else if (sign === 'transit') {
    ctx.roundRect(-2.7, -3.6, 5.4, 6, 1.4);
    ctx.moveTo(-2.7, -0.4);
    ctx.lineTo(2.7, -0.4);
    ctx.moveTo(-1.6, 2.4);
    ctx.lineTo(-2.6, 4);
    ctx.moveTo(1.6, 2.4);
    ctx.lineTo(2.6, 4);
  } else if (sign === 'park') {
    ctx.moveTo(0, -4);
    ctx.lineTo(3, 1.4);
    ctx.lineTo(-3, 1.4);
    ctx.closePath();
    ctx.moveTo(0, 1.4);
    ctx.lineTo(0, 3.8);
  } else {
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.restore();
}

export interface LabelJob {
  readonly ctx: CanvasRenderingContext2D;
  readonly palette: MapPalette;
  readonly width: number;
  readonly height: number;
  /** Puts a point of the world, as parts of it, on the canvas. */
  readonly toCanvas: (x: number, y: number) => { readonly x: number; readonly y: number };
}

/** Places names by importance: none covers another one or a `taken` spot. */
export function drawLabels(
  job: LabelJob,
  labels: readonly MapLabel[],
  taken: readonly Box[],
): void {
  const { ctx, palette, toCanvas } = job;
  const boxes: Box[] = [...taken];
  const seen = new Map<string, { readonly x: number; readonly y: number }[]>();
  const free = (box: Box): boolean =>
    boxes.every(
      (one) =>
        box.x >= one.x + one.width ||
        one.x >= box.x + box.width ||
        box.y >= one.y + one.height ||
        one.y >= box.y + box.height,
    );
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);
  for (const label of [...labels].sort((a, b) => a.order - b.order)) {
    const font = `${label.weight} ${label.size}px ${FONT}`;
    const spot = middleOf(label.line, toCanvas);
    if (spot.x < -40 || spot.y < -20 || spot.x > job.width + 40 || spot.y > job.height + 20)
      continue;
    if (seen.get(label.text)?.some((one) => Math.hypot(one.x - spot.x, one.y - spot.y) < 260))
      continue;
    ctx.font = font;
    const width = widthOf(ctx, font, label.text);
    let angle = 0;
    if (label.line.length > 2) {
      if (spot.length < width + 12 || spot.bend > 0.35) continue;
      angle = spot.angle;
    }
    const drop = label.sign ? 15 : 0;
    const across = Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * label.size + 8;
    const down = Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * label.size + 6;
    const box: Box = {
      x: spot.x - across / 2,
      y: spot.y - (label.sign ? 10 : down / 2),
      width: across,
      height: label.sign ? drop + 10 + down / 2 : down,
    };
    if (!free(box)) continue;
    boxes.push(box);
    seen.set(label.text, [...(seen.get(label.text) ?? []), spot]);
    if (label.sign) {
      ctx.fillStyle = palette[label.ink];
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = palette.onBadge;
      drawSign(ctx, label.sign, spot.x, spot.y);
    }
    ctx.save();
    ctx.translate(spot.x, spot.y + drop);
    ctx.rotate(angle);
    ctx.strokeStyle = palette.halo;
    ctx.lineWidth = 3;
    ctx.strokeText(label.text, 0, 0);
    ctx.fillStyle = palette[label.ink];
    ctx.fillText(label.text, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

/** The middle of a line on the canvas, its direction there, how long it is and how bent. */
function middleOf(
  line: Float64Array,
  toCanvas: LabelJob['toCanvas'],
): {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly length: number;
  readonly bend: number;
} {
  const points: { readonly x: number; readonly y: number }[] = [];
  for (let at = 0; at + 1 < line.length; at += 2)
    points.push(toCanvas(line[at] ?? 0, line[at + 1] ?? 0));
  const first = points[0] ?? { x: 0, y: 0 };
  const last = points[points.length - 1] ?? first;
  let length = 0;
  for (let at = 1; at < points.length; at += 1) {
    const from = points[at - 1] ?? first;
    const to = points[at] ?? first;
    length += Math.hypot(to.x - from.x, to.y - from.y);
  }
  let left = length / 2;
  let spot = first;
  for (let at = 1; at < points.length; at += 1) {
    const from = points[at - 1] ?? first;
    const to = points[at] ?? first;
    const step = Math.hypot(to.x - from.x, to.y - from.y);
    if (step >= left && step > 0) {
      const part = left / step;
      spot = { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
      break;
    }
    left -= step;
  }
  const straight = Math.hypot(last.x - first.x, last.y - first.y);
  let angle = Math.atan2(last.y - first.y, last.x - first.x);
  if (angle > Math.PI / 2) angle -= Math.PI;
  if (angle <= -Math.PI / 2) angle += Math.PI;
  return { ...spot, angle, length, bend: length > 0 ? 1 - straight / length : 0 };
}
