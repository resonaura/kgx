/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Places by their names, and names by their places, from Photon over OpenStreetMap: no key. */
import { kindOf, type PlaceKind } from '../places/kinds.js';
import type { LngLat } from '../style/overlay.js';
import { askJson, isRecord, listOf, textOf, type Ask } from './ask.js';

export interface MapPlace {
  readonly id: string;
  readonly name: string;
  /** Street, town and country, without the name itself. */
  readonly address: string;
  /** The same in lines, as it is written on a letter. */
  readonly lines: readonly string[];
  readonly at: LngLat;
  readonly kind: PlaceKind;
  /** The word of OpenStreetMap for what it is, such as `museum`. */
  readonly word?: string;
  /** West, south, east, north of a place that is wide, such as a town. */
  readonly extent?: readonly [number, number, number, number];
}

const PHOTON = 'https://photon.komoot.io';
/** The languages that it answers in; others get the names that are used there. */
const SPOKEN = new Set(['en', 'de', 'fr']);

const joined = (...parts: readonly (string | undefined)[]): string =>
  [...new Set(parts.filter((part) => part !== undefined && part !== ''))].join(', ');

/** The code stands before the town in most of the world, and after it where English is written. */
function townLine(
  town: string | undefined,
  state: string | undefined,
  code: string | undefined,
  english: boolean,
): string {
  if (english) return [joined(town, state), code].filter(Boolean).join(' ');
  return joined([code, town].filter(Boolean).join(' '), state === town ? undefined : state);
}

/** Reads one place of an answer. */
function placeOf(feature: unknown): MapPlace | undefined {
  if (!isRecord(feature) || !isRecord(feature.geometry) || !isRecord(feature.properties))
    return undefined;
  const { properties: said } = feature;
  const [longitude, latitude] = listOf(feature.geometry.coordinates);
  if (typeof longitude !== 'number' || typeof latitude !== 'number') return undefined;
  const get = (key: string): string | undefined => textOf(said[key]);
  const [street, number, countryCode] = [get('street'), get('housenumber'), get('countrycode')];
  // The number stands before the street where English and French are written, and after elsewhere.
  const english = ['US', 'CA', 'GB', 'IE', 'AU', 'NZ'].includes(countryCode ?? '');
  const before = english || countryCode === 'FR';
  const house =
    street && number ? (before ? `${number} ${street}` : `${street}, ${number}`) : street;
  const named = get('name');
  const town = get('city') ?? get('town') ?? get('village') ?? get('locality') ?? get('county');
  const name = named ?? house ?? town;
  if (name === undefined) return undefined;
  const lines = [
    named === undefined ? undefined : house,
    townLine(town === name ? undefined : town, get('state'), get('postcode'), english),
    get('country') === name ? undefined : get('country'),
  ].filter((line) => line !== undefined && line !== '' && line !== name);
  const word = get('osm_value');
  const extent = listOf(said.extent).filter((one) => typeof one === 'number');
  const [west, north, east, south] = extent;
  const sided =
    west !== undefined && north !== undefined && east !== undefined && south !== undefined;
  return {
    id: `${get('osm_type') ?? 'P'}${String(said.osm_id ?? `${longitude},${latitude}`)}`,
    name,
    address: joined(...lines),
    lines: lines.flatMap((line) => line ?? []),
    at: [longitude, latitude],
    kind: kindOf(word, get('osm_key')),
    ...(word && word !== 'yes' ? { word } : {}),
    ...(sided ? { extent: [west, south, east, north] as const } : {}),
  };
}

function placesOf(answer: unknown): readonly MapPlace[] {
  const features = isRecord(answer) ? listOf(answer.features) : [];
  const places = new Map<string, MapPlace>();
  for (const feature of features) {
    const place = placeOf(feature);
    if (!place) continue;
    // One thing is often there as its door and as its walls.
    const same = `${place.name}|${place.address}`;
    if (!places.has(same)) places.set(same, place);
  }
  return [...places.values()];
}

const languageOf = (language: string): Record<string, string> => {
  const plain = language.split('-')[0] ?? language;
  return SPOKEN.has(plain) ? { lang: plain } : {};
};

export interface PlaceQuery {
  readonly text: string;
  readonly language: string;
  /** Places near here come first. */
  readonly near?: LngLat;
  readonly zoom?: number;
  readonly limit?: number;
}

export async function findPlaces(
  { text, language, near, zoom, limit = 8 }: PlaceQuery,
  ask: Ask = {},
): Promise<readonly MapPlace[]> {
  const query = new URLSearchParams({
    q: text,
    limit: String(limit),
    ...languageOf(language),
    // About a street wide is near enough for what comes first, and tells no more of a person.
    ...(near ? { lon: near[0].toFixed(3), lat: near[1].toFixed(3) } : {}),
    ...(near && zoom !== undefined ? { zoom: String(Math.round(zoom)) } : {}),
  });
  return placesOf(await askJson(`${PHOTON}/api/?${query}`, ask));
}

function sqDistMeters(
  [lonA, latA]: LngLat,
  [lonB, latB]: readonly [number, number],
): number {
  const dx = (lonB - lonA) * 111_320 * Math.cos((latA * Math.PI) / 180);
  const dy = (latB - latA) * 111_320;
  return dx * dx + dy * dy;
}

export async function placeAt(
  [longitude, latitude]: LngLat,
  language: string,
  ask: Ask = {},
): Promise<MapPlace | undefined> {
  const query = new URLSearchParams({
    lon: String(longitude),
    lat: String(latitude),
    limit: '8',
    radius: '0.15',
    ...languageOf(language),
  });
  const answer = await askJson(`${PHOTON}/reverse?${query}`, ask);
  const rawFeatures = isRecord(answer) ? listOf(answer.features) : [];
  const origin: LngLat = [longitude, latitude];
  // Prefer the closest actual house/building with its own housenumber + street over bare roads or POIs.
  const rankedHouses = rawFeatures
    .filter((f): f is Record<string, unknown> => isRecord(f) && isRecord(f.properties))
    .filter((f) => {
      const p = f.properties as Record<string, unknown>;
      return Boolean(textOf(p.housenumber) && textOf(p.street));
    })
    .map((f) => {
      const p = f.properties as Record<string, unknown>;
      const isHouse = textOf(p.type) === 'house' || textOf(p.osm_key) === 'building';
      const coords = isRecord(f.geometry) ? listOf(f.geometry.coordinates) : [];
      const [lon, lat] = coords;
      const dist =
        typeof lon === 'number' && typeof lat === 'number'
          ? sqDistMeters(origin, [lon, lat])
          : Number.POSITIVE_INFINITY;
      return { feature: f, isHouse, dist };
    })
    .sort((a, b) => (a.isHouse !== b.isHouse ? (a.isHouse ? -1 : 1) : a.dist - b.dist));
  const bestHouse = rankedHouses[0] ? placeOf(rankedHouses[0].feature) : undefined;
  return bestHouse ?? placesOf(answer)[0];
}
