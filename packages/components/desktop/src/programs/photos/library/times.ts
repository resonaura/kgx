/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { LibraryPhoto } from './types.js';

export type Span = 'day' | 'month' | 'year';

export interface PhotoGroup {
  /** `2026-12-29`, `2026-12` or `2026`, by the clock of the person. */
  readonly id: string;
  /** The first moment of it. */
  readonly at: number;
  readonly photos: readonly LibraryPhoto[];
  /** Where most of them were taken. */
  readonly place: string | null;
}

const two = (value: number): string => String(value).padStart(2, '0');

export function spanOf(at: number, span: Span): string {
  const date = new Date(at);
  const year = String(date.getFullYear());
  if (span === 'year') return year;
  const month = `${year}-${two(date.getMonth() + 1)}`;
  return span === 'month' ? month : `${month}-${two(date.getDate())}`;
}

function startOf(at: number, span: Span): number {
  const date = new Date(at);
  return new Date(
    date.getFullYear(),
    span === 'year' ? 0 : date.getMonth(),
    span === 'day' ? date.getDate() : 1,
  ).getTime();
}

/** The place that is named most often, if there is one. */
export function placeOf(photos: readonly LibraryPhoto[]): string | null {
  const said = new Map<string, number>();
  for (const { locationLabel } of photos)
    if (locationLabel) said.set(locationLabel, (said.get(locationLabel) ?? 0) + 1);
  return [...said].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Photos of one day, month or year together, in the order that they come in. */
export function groupsBy(photos: readonly LibraryPhoto[], span: Span): readonly PhotoGroup[] {
  const groups = new Map<string, LibraryPhoto[]>();
  for (const photo of photos) {
    const id = spanOf(photo.takenAt, span);
    const group = groups.get(id);
    if (group) group.push(photo);
    else groups.set(id, [photo]);
  }
  return [...groups].map(([id, of]) => ({
    id,
    at: startOf(of[0]?.takenAt ?? 0, span),
    photos: of,
    place: placeOf(of),
  }));
}

/** The best to show first: a favourite, then one that is not a picture of the screen. */
export const faceOf = (photos: readonly LibraryPhoto[]): LibraryPhoto | undefined =>
  photos.toSorted((a, b) => worthOf(b) - worthOf(a))[0];

export function worthOf(photo: LibraryPhoto): number {
  let worth = 0;
  if (photo.favorite) worth += 4;
  if (photo.edit) worth += 1.5;
  if (photo.caption !== '' || photo.people.length > 0) worth += 1;
  if (photo.shot?.model) worth += 0.6;
  if (photo.kinds.has('screenshot') || photo.kinds.has('recording')) worth -= 6;
  const { width = 0, height = 0 } = photo;
  if (width * height > 2_000_000) worth += 0.4;
  if (photo.mediaType === 'video') worth -= 0.5;
  return worth;
}

const DAY = 86_400_000;
const EARTH = 6371;

/** Kilometres over the ground. */
export function kilometres(
  a: { readonly latitude: number; readonly longitude: number },
  b: { readonly latitude: number; readonly longitude: number },
): number {
  const rad = Math.PI / 180;
  const across = Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2;
  const up = Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2;
  const all = up + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * across;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(all)));
}

/** Where the person takes most of the photos, on a net of about ten kilometres. */
export function homeOf(photos: readonly LibraryPhoto[]) {
  const nets = new Map<string, { days: Set<string>; latitude: number; longitude: number }>();
  for (const { shot, takenAt } of photos) {
    if (!shot?.place) continue;
    const { latitude, longitude } = shot.place;
    const id = `${latitude.toFixed(1)},${longitude.toFixed(1)}`;
    const net = nets.get(id) ?? { days: new Set(), latitude, longitude };
    net.days.add(spanOf(takenAt, 'day'));
    nets.set(id, net);
  }
  return [...nets.values()].toSorted((a, b) => b.days.size - a.days.size)[0] ?? null;
}

/** Days in a row that were spent far from home. */
export function tripsOf(photos: readonly LibraryPhoto[]): readonly PhotoGroup[] {
  const home = homeOf(photos);
  const homeName = placeOf(photos);
  const away = (photo: LibraryPhoto): boolean =>
    photo.shot?.place && home
      ? kilometres(photo.shot.place, home) > 80
      : photo.locationLabel !== undefined && photo.locationLabel !== homeName;
  const trips: LibraryPhoto[][] = [];
  for (const photo of photos.filter(away).toSorted((a, b) => a.takenAt - b.takenAt)) {
    const trip = trips.at(-1);
    const last = trip?.at(-1);
    if (trip && last && photo.takenAt - last.takenAt <= 2 * DAY) trip.push(photo);
    else trips.push([photo]);
  }
  return trips
    .filter(({ length }) => length > 1)
    .map((of) => ({
      id: `trip ${of[0]?.id ?? ''}`,
      at: of[0]?.takenAt ?? 0,
      photos: of,
      place: placeOf(of),
    }))
    .toReversed();
}

export interface Memory extends PhotoGroup {
  /** What it is a memory of: a day of another year, a trip, a day with many photos, a person. */
  readonly of: 'on-this-day' | 'trip' | 'day' | 'month' | 'person' | 'year';
  readonly name?: string;
}

/** Collections that make themselves. The same photo is not the face of two of them, if it can be. */
export function memoriesOf(photos: readonly LibraryPhoto[], now: number): readonly Memory[] {
  const good = photos.filter((photo) => worthOf(photo) > -3);
  const today = new Date(now);
  const out: Memory[] = [];
  const pastDays = good.filter(({ takenAt }) => {
    const date = new Date(takenAt);
    return (
      date.getFullYear() < today.getFullYear() &&
      date.getMonth() === today.getMonth() &&
      Math.abs(date.getDate() - today.getDate()) <= 1
    );
  });
  for (const group of groupsBy(pastDays, 'year'))
    out.push({ ...group, id: `on-this-day ${group.id}`, of: 'on-this-day' });
  for (const trip of tripsOf(good)) out.push({ ...trip, of: 'trip' });
  for (const day of groupsBy(good, 'day'))
    if (day.photos.length >= 8) out.push({ ...day, of: 'day' });
  const people = new Set(good.flatMap((photo) => photo.people));
  for (const name of people) {
    const of = good.filter((photo) => photo.people.includes(name));
    if (of.length >= 3)
      out.push({
        id: `person ${name}`,
        at: of.at(-1)?.takenAt ?? 0,
        photos: of,
        place: null,
        of: 'person',
        name,
      });
  }
  for (const month of groupsBy(good, 'month'))
    if (month.photos.length >= 4) out.push({ ...month, of: 'month' });
  for (const year of groupsBy(good, 'year'))
    if (Number(year.id) < today.getFullYear() && year.photos.length >= 6)
      out.push({ ...year, of: 'year' });
  return out;
}
