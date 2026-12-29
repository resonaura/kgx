/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { PLAIN, TINTS, type Filters } from './filters.js';
import { PAPERS, type Paper } from './palette.js';
import { FIRST_AIM, type Aim } from './view.js';

export interface Shot {
  readonly path: string;
  readonly made: number;
  /** How it was seen: that is what it opens with. */
  readonly aim: Aim;
  readonly filters: Filters;
  /** A small picture as the address of its data. */
  readonly small: string;
}
export const FACES = ['sans', 'serif', 'rounded', 'mono'] as const;
export type ReaderFace = (typeof FACES)[number];
export interface Reading {
  readonly face: ReaderFace;
  readonly size: number;
  readonly spacing: number;
  readonly paper: Paper;
  readonly bold: boolean;
  readonly rate: number;
  /** The voice for a language, by its first two letters. */
  readonly voices: Readonly<Record<string, string>>;
}
export interface Kept {
  readonly source: string | null;
  readonly sidebar: boolean;
  readonly drawer: boolean;
  readonly follow: boolean;
  readonly filters: Filters;
  readonly reading: Reading;
  readonly shots: readonly Shot[];
}
export const SIZES = { least: 14, most: 72 } as const;
export const SPACINGS = { least: 1.1, most: 2.6 } as const;
export const RATES = { least: 0.5, most: 2.5 } as const;

export const FIRST: Kept = {
  source: null,
  sidebar: true,
  drawer: false,
  follow: false,
  filters: PLAIN,
  reading: {
    face: 'sans',
    size: 24,
    spacing: 1.5,
    paper: 'system',
    bold: false,
    rate: 1,
    voices: {},
  },
  shots: [],
};
/** More would not fit where a page keeps things. The files stay all the same. */
export const MOST_SHOTS = 60;

type Fields = Readonly<Record<string, unknown>>;
const fieldsOf = (value: unknown): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
const between = (value: unknown, least: number, most: number, or: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(most, Math.max(least, value)) : or;
const flag = (value: unknown, or: boolean): boolean => (typeof value === 'boolean' ? value : or);
const oneOf = <T extends string>(all: readonly T[], value: unknown, or: T): T =>
  all.find((one) => one === value) ?? or;

function filtersIn(value: unknown): Filters {
  const found = fieldsOf(value);
  return {
    brightness: between(found.brightness, -1, 1, 0),
    contrast: between(found.contrast, -1, 1, 0),
    saturation: between(found.saturation, -1, 1, 0),
    gray: flag(found.gray, false),
    invert: flag(found.invert, false),
    boost: flag(found.boost, false),
    tint: oneOf(TINTS, found.tint, 'none'),
  };
}
function shotIn(value: unknown): readonly Shot[] {
  const { path, made, aim, filters, small } = fieldsOf(value);
  if (typeof path !== 'string' || typeof made !== 'number' || typeof small !== 'string') return [];
  const { zoom, x, y, turns } = fieldsOf(aim);
  return [
    {
      path,
      made,
      small,
      aim: {
        zoom: between(zoom, 1, 15, FIRST_AIM.zoom),
        x: between(x, 0, 1, FIRST_AIM.x),
        y: between(y, 0, 1, FIRST_AIM.y),
        turns: Math.round(between(turns, 0, 3, 0)),
      },
      filters: filtersIn(filters),
    },
  ];
}

export function kept(text: string | null): Kept {
  if (text === null) return FIRST;
  let found: Fields;
  try {
    found = fieldsOf(JSON.parse(text));
  } catch {
    // What is not readable is as if nothing were kept.
    return FIRST;
  }
  const reading = fieldsOf(found.reading);
  const { reading: first } = FIRST;
  return {
    source: typeof found.source === 'string' ? found.source : null,
    sidebar: flag(found.sidebar, FIRST.sidebar),
    drawer: flag(found.drawer, FIRST.drawer),
    follow: flag(found.follow, FIRST.follow),
    filters: filtersIn(found.filters),
    reading: {
      face: oneOf(FACES, reading.face, first.face),
      size: between(reading.size, SIZES.least, SIZES.most, first.size),
      spacing: between(reading.spacing, SPACINGS.least, SPACINGS.most, first.spacing),
      paper: oneOf(PAPERS, reading.paper, first.paper),
      bold: flag(reading.bold, first.bold),
      rate: between(reading.rate, RATES.least, RATES.most, first.rate),
      voices: Object.fromEntries(
        Object.entries(fieldsOf(reading.voices)).filter(
          (one): one is [string, string] => typeof one[1] === 'string',
        ),
      ),
    },
    shots: Array.isArray(found.shots) ? found.shots.flatMap(shotIn).slice(0, MOST_SHOTS) : [],
  };
}
