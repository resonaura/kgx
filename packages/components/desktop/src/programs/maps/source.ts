/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readTile, type VectorTile } from './mvt.js';

/** Open data without a key; the page it names says where the newest tiles lie. */
const CATALOGUE = 'https://tiles.openfreemap.org/planet';
const PICTURES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile';
/** Vector tiles stop here; closer looks enlarge the same data. */
export const DEEPEST = 14;
const DEEPEST_PICTURE = 18;
const RETRY_MS = 8000;

export interface TilePlace {
  readonly z: number;
  readonly x: number;
  readonly y: number;
}
export const placeKey = (place: TilePlace): string => `${place.z}/${place.x}/${place.y}`;

type Kept<T> =
  | { readonly state: 'loading' }
  | { readonly state: 'ready'; readonly value: T }
  | { readonly state: 'failed'; readonly at: number };

const listeners = new Set<() => void>();
const tell = (): void => {
  for (const listener of listeners) listener();
};
/** Calls back whenever more of the map can be drawn. */
export function subscribeMap(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Keeps the last used values, loads what is missing, tries again after a failure. */
class Shelf<T> {
  readonly #kept = new Map<string, Kept<T>>();
  readonly #room: number;
  readonly #load: (place: TilePlace) => Promise<T>;
  constructor(room: number, load: (place: TilePlace) => Promise<T>) {
    this.#room = room;
    this.#load = load;
  }
  take(place: TilePlace): T | undefined {
    const key = placeKey(place);
    const found = this.#kept.get(key);
    if (found?.state === 'loading') return undefined;
    if (found?.state === 'failed' && Date.now() - found.at < RETRY_MS) return undefined;
    if (found?.state === 'ready') {
      this.#kept.delete(key);
      this.#kept.set(key, found);
      return found.value;
    }
    this.#keep(key, { state: 'loading' });
    this.#load(place).then(
      (value) => {
        this.#keep(key, { state: 'ready', value });
        tell();
      },
      () => this.#keep(key, { state: 'failed', at: Date.now() }),
    );
    return undefined;
  }
  #keep(key: string, value: Kept<T>): void {
    this.#kept.delete(key);
    this.#kept.set(key, value);
    for (const [oldest, one] of this.#kept) {
      if (this.#kept.size <= this.#room) break;
      if (one.state !== 'loading') this.#kept.delete(oldest);
    }
  }
}

async function ask(url: string): Promise<Response> {
  const reply = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!reply.ok) throw new Error(`The map answered ${reply.status}`);
  return reply;
}

let template: Promise<string> | undefined;
async function findTemplate(): Promise<string> {
  const page: unknown = await (await ask(CATALOGUE)).json();
  const tiles = typeof page === 'object' && page !== null && 'tiles' in page ? page.tiles : null;
  const first: unknown = Array.isArray(tiles) ? tiles[0] : undefined;
  if (typeof first !== 'string' || !first.startsWith('https://tiles.openfreemap.org/'))
    throw new Error('The map does not say where its tiles are');
  return first;
}
async function loadVector(place: TilePlace): Promise<VectorTile> {
  template ??= findTemplate();
  let found: string;
  try {
    found = await template;
  } catch (error) {
    template = undefined;
    throw error;
  }
  const url = found
    .replace('{z}', String(place.z))
    .replace('{x}', String(place.x))
    .replace('{y}', String(place.y));
  return readTile(new Uint8Array(await (await ask(url)).arrayBuffer()));
}

const vectors = new Shelf<VectorTile>(40, loadVector);
const pictures = new Shelf<ImageBitmap>(160, async (place) =>
  createImageBitmap(await (await ask(`${PICTURES}/${place.z}/${place.y}/${place.x}`)).blob()),
);

export const vectorTile = (place: TilePlace): VectorTile | undefined => vectors.take(place);
export const pictureTile = (place: TilePlace): ImageBitmap | undefined =>
  place.z > DEEPEST_PICTURE ? undefined : pictures.take(place);

export const parentOf = (place: TilePlace, depth: number): TilePlace => {
  const up = Math.max(0, place.z - depth);
  const step = 2 ** (place.z - up);
  return { z: up, x: Math.floor(place.x / step), y: Math.floor(place.y / step) };
};
