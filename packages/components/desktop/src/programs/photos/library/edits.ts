/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { base64ToBytes, bytesToBase64 } from '../../media/types.js';
import { DEFAULT_PHOTO_EDIT, FILTER_PRESETS } from '../../viewer/presets.js';
import type {
  CropRect,
  CurvePoint,
  ImageTransform,
  MarkupItem,
  PhotoEditState,
  PixelMask,
  RetouchStroke,
  SelectiveColor,
} from '../../viewer/types.js';

type Fields = Readonly<Record<string, unknown>>;
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** Runs of one value: how many of them, and which. Masks are large and plain. */
function packed({ data }: PixelMask): Uint8Array {
  const out: number[] = [];
  for (let at = 0; at < data.length;) {
    const value = data[at] ?? 0;
    let count = 1;
    while (count < 65_535 && at + count < data.length && data[at + count] === value) count += 1;
    out.push(count >> 8, count & 255, value);
    at += count;
  }
  return Uint8Array.from(out);
}

function maskFrom(value: unknown): PixelMask | null {
  if (!isFields(value)) return null;
  const { width, height, runs } = value;
  if (!isNumber(width) || !isNumber(height) || typeof runs !== 'string') return null;
  if (!(width > 0 && height > 0) || width * height > 67_108_864) return null;
  const from = base64ToBytes(runs);
  const data = new Uint8Array(width * height);
  let to = 0;
  for (let at = 0; at + 2 < from.length; at += 3) {
    const count = ((from[at] ?? 0) << 8) | (from[at + 1] ?? 0);
    data.fill(from[at + 2] ?? 0, to, to + count);
    to += count;
  }
  return to === data.length ? { width, height, data } : null;
}

/** The numbers of `plain`, each as it was kept, if it was. */
function numbers<T extends object>(plain: T, value: unknown): T {
  if (!isFields(value)) return plain;
  const out = { ...plain };
  for (const [key, own] of Object.entries(plain)) {
    const kept = value[key];
    if (typeof own === typeof kept && (typeof kept !== 'number' || Number.isFinite(kept)))
      Reflect.set(out, key, kept);
  }
  return out;
}

const isPoint = (value: unknown): value is CurvePoint =>
  isFields(value) && isNumber(value['x']) && isNumber(value['y']);
const isPoints = (value: unknown): value is readonly CurvePoint[] =>
  Array.isArray(value) && value.length > 0 && value.every(isPoint);
const isRect = (value: unknown): value is CropRect =>
  isPoint(value) &&
  isFields(value) &&
  isNumber(value['width']) &&
  isNumber(value['height']) &&
  value['width'] > 0 &&
  value['height'] > 0;
const isSelective = (value: unknown): value is SelectiveColor =>
  isFields(value) &&
  ['hue', 'range', 'turn', 'saturation', 'brightness'].every((key) => isNumber(value[key]));

const isStroke = (value: unknown): value is RetouchStroke =>
  isFields(value) &&
  isPoints(value['points']) &&
  isNumber(value['radius']) &&
  value['radius'] > 0 &&
  isPoint(value['from']);

const BOX = ['x', 'y', 'width', 'height'] as const;
const NEEDS: Readonly<Record<MarkupItem['kind'], readonly string[]>> = {
  pen: [],
  highlighter: [],
  rect: BOX,
  ellipse: BOX,
  redact: BOX,
  callout: [...BOX, 'tailX', 'tailY'],
  loupe: ['x', 'y', 'radius', 'zoom'],
  line: ['x1', 'y1', 'x2', 'y2'],
  arrow: ['x1', 'y1', 'x2', 'y2'],
  text: ['x', 'y', 'fontSize'],
  note: ['x', 'y'],
  mark: [],
  signature: BOX,
};
const isKind = (value: unknown): value is MarkupItem['kind'] =>
  typeof value === 'string' && Object.hasOwn(NEEDS, value);

function isMark(value: unknown): value is MarkupItem {
  if (!isFields(value) || typeof value['id'] !== 'string' || !isKind(value['kind'])) return false;
  const { kind } = value;
  if (![...NEEDS[kind], 'strokeWidth', 'opacity'].every((key) => isNumber(value[key])))
    return false;
  if (typeof value['color'] !== 'string') return false;
  if (kind === 'pen' || kind === 'highlighter') return isPoints(value['points']);
  if (kind === 'text' || kind === 'note') return typeof value['text'] === 'string';
  if (kind === 'signature')
    return Array.isArray(value['strokes']) && value['strokes'].every(isPoints);
  // Words are marked in documents, and a photo has none.
  return kind !== 'mark';
}

function transformFrom(value: unknown): ImageTransform {
  const plain = DEFAULT_PHOTO_EDIT.transform;
  if (!isFields(value)) return plain;
  const turned = numbers(plain, value);
  const rotation = [0, 90, 180, 270].includes(turned.rotation) ? turned.rotation : 0;
  return { ...turned, rotation, crop: isRect(value['crop']) ? value['crop'] : null };
}

/** An edit as it was kept. What is new since then has the value that changes nothing. */
export function editFrom(value: unknown): PhotoEditState | null {
  if (!isFields(value)) return null;
  const plain = DEFAULT_PHOTO_EDIT;
  const { curves, selective, retouch, markup, presetIntensity } = value;
  const curve = (key: keyof PhotoEditState['curves']): readonly CurvePoint[] => {
    const kept = isFields(curves) ? curves[key] : undefined;
    return isPoints(kept) ? kept : plain.curves[key];
  };
  return {
    preset: FILTER_PRESETS.find(({ id }) => id === value['preset'])?.id ?? 'original',
    presetIntensity: isNumber(presetIntensity) ? presetIntensity : 1,
    adjustments: numbers(plain.adjustments, value['adjustments']),
    grain: numbers(plain.grain, value['grain']),
    levels: numbers(plain.levels, value['levels']),
    curves: { all: curve('all'), red: curve('red'), green: curve('green'), blue: curve('blue') },
    selective: Array.isArray(selective) ? selective.filter(isSelective) : [],
    retouch: Array.isArray(retouch) ? retouch.filter(isStroke) : [],
    erased: maskFrom(value['erased']),
    size: numbers(plain.size, value['size']),
    transform: transformFrom(value['transform']),
    markup: Array.isArray(markup) ? markup.filter(isMark) : [],
  };
}

export const editInto = ({ erased, ...edit }: PhotoEditState): Fields => ({
  ...edit,
  erased: erased && {
    width: erased.width,
    height: erased.height,
    runs: bytesToBase64(packed(erased)),
  },
});
