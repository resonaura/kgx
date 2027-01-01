/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Shot } from '../../media/shot.js';
import { editFrom, editInto } from './edits.js';
import {
  type Album,
  type AlbumRule,
  type NotePatch,
  type PhotoFacts,
  type PhotoNote,
  type RuleField,
  type RuleTest,
} from './types.js';
import { TESTS } from './rules.js';

/** All that the library knows besides the files themselves. */
export interface LibraryBook {
  readonly visibleCount?: number;
  readonly notes: ReadonlyMap<string, PhotoNote>;
  readonly facts: ReadonlyMap<string, PhotoFacts>;
  readonly albums: readonly Album[];
}

export const EMPTY_BOOK: LibraryBook = {
  notes: new Map(),
  facts: new Map(),
  albums: [],
};

type Fields = Readonly<Record<string, unknown>>;
export const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;
const number = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const texts = (value: unknown): readonly string[] | undefined =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string') : undefined;
const truth = (value: unknown): true | undefined => (value === true ? true : undefined);

/** Without the fields that say nothing. */
export const noted = (note: PhotoNote | undefined, patch: NotePatch): PhotoNote =>
  told<NotePatch>({ ...note, ...patch }) as PhotoNote;

function told<T extends object>(value: T): T {
  const out = { ...value };
  for (const key of Object.keys(out))
    if (Reflect.get(out, key) === undefined) Reflect.deleteProperty(out, key);
  return out;
}

const SHOT_TEXTS = ['make', 'model', 'lens', 'software', 'artist', 'copyright', 'taken'] as const;
const SHOT_NUMBERS = [
  'exposure',
  'aperture',
  'iso',
  'focal',
  'focal35',
  'bias',
  'altitude',
] as const;

const SCENES = ['portrait', 'panorama'] as const;

function shotFrom(value: unknown): Shot | undefined {
  if (!isFields(value)) return undefined;
  const { place, flash, scene } = value;
  const latitude = isFields(place) ? number(place['latitude']) : undefined;
  const longitude = isFields(place) ? number(place['longitude']) : undefined;
  return told({
    ...Object.fromEntries(SHOT_TEXTS.map((key) => [key, text(value[key])])),
    ...Object.fromEntries(SHOT_NUMBERS.map((key) => [key, number(value[key])])),
    flash: typeof flash === 'boolean' ? flash : undefined,
    scene: SCENES.find((one) => one === scene),
    place: latitude === undefined || longitude === undefined ? undefined : { latitude, longitude },
  });
}

function factsFrom(value: unknown): PhotoFacts | null {
  if (!isFields(value) || typeof value['stamp'] !== 'string') return null;
  const look = text(value['look']);
  return told({
    stamp: value['stamp'],
    width: number(value['width']),
    height: number(value['height']),
    shot: shotFrom(value['shot']),
    keywords: texts(value['keywords']),
    look: look && /^[0-9a-f]{16}$/.test(look) ? look : undefined,
  });
}

function noteFrom(value: unknown): PhotoNote | null {
  if (!isFields(value)) return null;
  return told({
    favorite: typeof value['favorite'] === 'boolean' ? value['favorite'] : undefined,
    title: text(value['title']),
    caption: text(value['caption']),
    keywords: texts(value['keywords']),
    people: texts(value['people']),
    takenAt: number(value['takenAt']),
    hidden: truth(value['hidden']),
    deletedAt: number(value['deletedAt']),
    addedAt: number(value['addedAt']),
    gone: truth(value['gone']),
    edit: editFrom(value['edit']) ?? undefined,
  });
}

const isField = (value: unknown): value is RuleField =>
  typeof value === 'string' && Object.hasOwn(TESTS, value);
function ruleFrom(value: unknown): readonly AlbumRule[] {
  if (!isFields(value) || !isField(value['field'])) return [];
  const { field } = value;
  const test = TESTS[field].find((one: RuleTest) => one === value['test']);
  return test ? [{ field, test, value: text(value['value']) ?? '' }] : [];
}

function albumFrom(value: unknown): readonly Album[] {
  if (!isFields(value)) return [];
  const [id, name] = [text(value['id']), text(value['name'])];
  if (id === undefined || name === undefined) return [];
  const { rules } = value;
  return [
    {
      id,
      name,
      photos: texts(value['photos']) ?? [],
      ...(isFields(rules) && Array.isArray(rules['of'])
        ? { rules: { all: rules['all'] !== false, of: rules['of'].flatMap(ruleFrom) } }
        : {}),
    },
  ];
}

function mapFrom<T>(value: unknown, read: (one: unknown) => T | null | undefined): Map<string, T> {
  const out = new Map<string, T>();
  if (isFields(value))
    for (const [id, one] of Object.entries(value)) {
      const known = read(one);
      if (known !== null && known !== undefined) out.set(id, known);
    }
  return out;
}

/** What cannot be read is left out, and never stops the library. */
export function readBook(saved: string | null): LibraryBook {
  let value: unknown = null;
  try {
    value = saved === null ? null : JSON.parse(saved);
  } catch {
    return EMPTY_BOOK;
  }
  if (!isFields(value)) return EMPTY_BOOK;
  return {
    ...(typeof value.visibleCount === 'number' &&
    Number.isSafeInteger(value.visibleCount) &&
    value.visibleCount >= 0
      ? { visibleCount: value.visibleCount }
      : {}),
    notes: mapFrom(value['notes'], noteFrom),
    facts: mapFrom(value['facts'], factsFrom),
    albums: Array.isArray(value['albums']) ? value['albums'].flatMap(albumFrom) : [],
  };
}

export const writeBook = ({ notes, facts, albums, visibleCount }: LibraryBook): string =>
  JSON.stringify({
    version: 1,
    visibleCount,
    notes: Object.fromEntries(
      [...notes].map(([id, { edit, ...note }]) => [
        id,
        edit ? { ...note, edit: editInto(edit) } : note,
      ]),
    ),
    facts: Object.fromEntries(facts),
    albums,
  });
