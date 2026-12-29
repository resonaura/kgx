/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  KINDS,
  type AlbumRule,
  type LibraryPhoto,
  type RuleField,
  type RuleTest,
} from './types.js';

/** What can be asked of each field, the first of them at first. */
export const TESTS: Readonly<Record<RuleField, readonly RuleTest[]>> = {
  title: ['contains', 'is', 'is-not'],
  keyword: ['is', 'is-not', 'contains'],
  person: ['is', 'is-not'],
  camera: ['contains', 'is', 'is-not'],
  lens: ['contains', 'is', 'is-not'],
  date: ['after', 'before', 'is'],
  kind: ['is', 'is-not'],
  favorite: ['is', 'is-not'],
  edited: ['is', 'is-not'],
  iso: ['over', 'under', 'is'],
  place: ['contains', 'is', 'is-not'],
};

const plain = (text: string): string => text.trim().toLowerCase();

function says(values: readonly string[], { test, value }: AlbumRule): boolean {
  const wanted = plain(value);
  const all = values.map(plain);
  if (test === 'contains') return all.some((one) => one.includes(wanted));
  const has = all.includes(wanted);
  return test === 'is-not' ? !has : has;
}

const dayOf = (at: number): string => {
  const date = new Date(at);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
};

/** Whether a photo is what one rule asks for. A rule that is not written to its end asks nothing. */
export function fits(photo: LibraryPhoto, rule: AlbumRule): boolean {
  const { field, test, value } = rule;
  if (field === 'favorite') return photo.favorite === (test === 'is');
  if (field === 'edited') return (photo.edit !== null) === (test === 'is');
  if (value.trim() === '') return true;
  switch (field) {
    case 'title':
      return says([photo.title || photo.filename], rule);
    case 'keyword':
      return says(photo.keywords, rule);
    case 'person':
      return says(photo.people, rule);
    case 'camera':
      return says([`${photo.shot?.model ?? photo.cameraModel ?? ''}`], rule);
    case 'lens':
      return says([photo.shot?.lens ?? ''], rule);
    case 'place':
      return says([photo.locationLabel ?? ''], rule);
    case 'kind': {
      const kind = KINDS.find((one) => one === value);
      return kind !== undefined && photo.kinds.has(kind) === (test === 'is');
    }
    case 'date': {
      const day = dayOf(photo.takenAt);
      return test === 'is' ? day === value : test === 'before' ? day < value : day > value;
    }
    case 'iso': {
      const iso = photo.shot?.iso;
      const wanted = Number(value);
      if (iso === undefined || !Number.isFinite(wanted)) return false;
      return test === 'is' ? iso === wanted : test === 'over' ? iso > wanted : iso < wanted;
    }
  }
}

export const takenBy = (
  photo: LibraryPhoto,
  { all, of }: { readonly all: boolean; readonly of: readonly AlbumRule[] },
): boolean => (all ? of.every((rule) => fits(photo, rule)) : of.some((rule) => fits(photo, rule)));
