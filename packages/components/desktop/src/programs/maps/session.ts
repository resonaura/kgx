/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  findPlaces,
  findRoutes,
  kindOf,
  placeAt,
  type LngLat,
  type MapCamera,
  type MapDepth,
  type MapGround,
  type MapHit,
  type MapPlace,
  type MapRoute,
  type RouteMode,
} from '@kgx/maps';
import type { StorePort } from '../../core/ports.js';
import { createValue, type Value } from '../../core/value.js';
import { readGeo } from '../geo.js';
import { readKept, type KeptMaps } from './kept.js';

/** Where the computer is, and how sure that is in metres. */
export interface Position {
  readonly at: LngLat;
  readonly accuracy: number;
}
/** One end of a way: a place, or wherever the computer is. */
export type Stop = MapPlace | 'here';

export interface Directions {
  readonly from: Stop | null;
  readonly to: Stop | null;
  readonly mode: RouteMode;
  readonly avoidBorders: boolean;
  readonly routes: readonly MapRoute[];
  readonly chosen: string | null;
  readonly finding: boolean;
  /** `none`: no way leads there; `failed`: the service was not reached. */
  readonly trouble: 'none' | 'failed' | null;
}
/** Where the map is asked to go. A new token asks anew. */
export type MapMove =
  | { readonly token: number; readonly to: Partial<MapCamera> }
  | { readonly token: number; readonly fit: readonly LngLat[] };

export interface MapsState {
  readonly ground: MapGround;
  readonly depth: MapDepth;
  readonly query: string;
  readonly found: readonly MapPlace[];
  readonly searching: boolean;
  readonly searchFailed: boolean;
  readonly place: MapPlace | null;
  /** The address of the place is still being asked for. */
  readonly naming: boolean;
  readonly saved: readonly MapPlace[];
  readonly recent: readonly MapPlace[];
  readonly directions: Directions | null;
  readonly here: Position | null;
  readonly locating: boolean;
  readonly locateFailed: boolean;
  readonly move: MapMove | null;
}

export interface MapsPorts {
  readonly storage?: StorePort;
  /** Asks the system where this computer is. Left out where there is no way to know. */
  readonly locate?: () => Promise<Position | undefined>;
  readonly find?: typeof findPlaces;
  readonly name?: typeof placeAt;
  readonly route?: typeof findRoutes;
  readonly language?: () => string;
  readonly copy?: (text: string) => void;
}

const TYPING_MS = 260;
const RECENT = 12;
const CLOSE = 16;

/** Before anything is known the whole earth is shown, with the hours of the day of here in front. */
const firstCamera = (): MapCamera => ({
  center: [-new Date().getTimezoneOffset() / 4, 32],
  zoom: 1.9,
  bearing: 0,
  pitch: 0,
});

const without = (places: readonly MapPlace[], id: string): readonly MapPlace[] =>
  places.filter((one) => one.id !== id);

/** All that the Maps program knows and does. Its windows and its menus share one. */
export class MapsSession {
  readonly #store: Value<MapsState>;
  readonly #ports: MapsPorts;
  #camera: MapCamera;
  #token = 0;
  #typing: ReturnType<typeof setTimeout> | undefined;
  #search = new AbortController();
  #naming = new AbortController();
  #routing = new AbortController();
  #saving: ReturnType<typeof setTimeout> | undefined;
  readonly state: () => MapsState;
  readonly subscribe: (listener: () => void) => () => void;

  constructor(ports: MapsPorts = {}) {
    this.#ports = ports;
    const kept = readKept(ports.storage?.load());
    this.#camera = kept.camera ?? firstCamera();
    this.#store = createValue<MapsState>({
      ground: kept.ground ?? 'standard',
      depth: kept.depth ?? '3d',
      query: '',
      found: [],
      searching: false,
      searchFailed: false,
      place: null,
      naming: false,
      saved: kept.saved ?? [],
      recent: kept.recent ?? [],
      directions: null,
      here: null,
      locating: false,
      locateFailed: false,
      move: null,
    });
    this.state = this.#store.state;
    this.subscribe = this.#store.subscribe;
  }

  get canLocate(): boolean {
    return this.#ports.locate !== undefined;
  }
  get camera(): MapCamera {
    return this.#camera;
  }

  #set(next: Partial<MapsState>): void {
    this.#store.set((state) => ({ ...state, ...next }));
  }
  #keep(): void {
    clearTimeout(this.#saving);
    this.#saving = setTimeout(() => this.#write(), 400);
  }
  #write(): void {
    const { ground, depth, saved, recent } = this.state();
    const kept: KeptMaps = { ground, depth, saved, recent, camera: this.#camera };
    this.#ports.storage?.save(JSON.stringify(kept));
  }
  #language(): string {
    return this.#ports.language?.() ?? 'en';
  }
  #go(to: Partial<MapCamera>): void {
    this.#set({ move: { token: ++this.#token, to } });
  }
  #fit(fit: readonly LngLat[]): void {
    this.#set({ move: { token: ++this.#token, fit } });
  }

  /** The map tells where it looks, so that the search and the next start know. */
  looked(camera: MapCamera): void {
    this.#camera = camera;
    this.#keep();
  }

  setGround(ground: MapGround): void {
    this.#set({ ground });
    this.#keep();
  }
  setDepth(depth: MapDepth): void {
    this.#set({ depth });
    this.#keep();
  }

  /** Looks for what is typed once the hand rests. */
  type(query: string): void {
    clearTimeout(this.#typing);
    this.#search.abort();
    const text = query.trim();
    if (text.length < 2) {
      this.#set({ query, found: [], searching: false, searchFailed: false });
      return;
    }
    this.#set({ query, searching: true, searchFailed: false });
    this.#typing = setTimeout(() => void this.find(text), TYPING_MS);
  }
  async find(text = this.state().query.trim()): Promise<readonly MapPlace[]> {
    clearTimeout(this.#typing);
    this.#search.abort();
    if (text === '') return [];
    const mine = new AbortController();
    this.#search = mine;
    this.#set({ searching: true, searchFailed: false });
    try {
      const found = await this.look(text, mine.signal);
      if (!mine.signal.aborted) this.#set({ found, searching: false });
      return found;
    } catch {
      // One that was given up is no failure; of others the person is told.
      if (!mine.signal.aborted) this.#set({ found: [], searching: false, searchFailed: true });
      return [];
    }
  }
  /** Places by a name, the near ones first. */
  look(text: string, signal: AbortSignal): Promise<readonly MapPlace[]> {
    const { center, zoom } = this.#camera;
    const query = { text, language: this.#language(), ...(zoom > 4 ? { near: center, zoom } : {}) };
    return (this.#ports.find ?? findPlaces)(query, { signal });
  }

  choose(place: MapPlace): void {
    this.#naming.abort();
    const recent = [place, ...without(this.state().recent, place.id)].slice(0, RECENT);
    this.#set({ place, recent, naming: false, query: '', found: [], searching: false });
    this.#keep();
    const { extent } = place;
    if (extent && Math.max(extent[2] - extent[0], extent[3] - extent[1]) > 0.02)
      this.#fit([
        [extent[0], extent[1]],
        [extent[2], extent[3]],
      ]);
    else this.#go({ center: place.at, zoom: Math.max(CLOSE, this.#camera.zoom) });
  }
  /** Goes where links lead. Of words the best place is taken, near what is looked at. */
  async follow(links: readonly string[]): Promise<void> {
    for (const link of links) {
      const geo = readGeo(link);
      if (!geo) continue;
      if (geo.query === undefined) {
        if (!geo.at) continue;
        const [lon, lat] = geo.at;
        this.#go({ center: [lon, lat], zoom: CLOSE });
        this.drop([lon, lat], '');
        continue;
      }
      if (geo.at) this.#go({ center: [geo.at[0], geo.at[1]], zoom: CLOSE });
      this.#set({ query: geo.query });
      const [first] = await this.find(geo.query);
      if (first && this.state().query === geo.query) this.choose(first);
    }
  }
  /** What was clicked on the map. */
  pick(hit: MapHit | undefined): void {
    if (!hit) {
      if (!this.state().directions) this.closePlace();
      return;
    }
    if (hit.on === 'line') this.chooseRoute(hit.id);
    if (hit.on !== 'place') return;
    const place: MapPlace = {
      id: `map:${hit.name}:${hit.at[0].toFixed(5)},${hit.at[1].toFixed(5)}`,
      name: hit.name,
      address: '',
      lines: [],
      at: hit.at,
      kind: kindOf(...hit.words),
      ...(hit.words[0] ? { word: hit.words[0] } : {}),
    };
    void this.#show(place, true);
  }
  /** Puts a mark where there is none, and asks what is there. */
  drop(at: LngLat, name: string): void {
    const id = `pin:${at[0].toFixed(6)},${at[1].toFixed(6)}`;
    void this.#show({ id, name, address: '', lines: [], at, kind: 'place' }, false);
  }
  /** Shows a place at once, and its address when that is known. */
  async #show(place: MapPlace, named: boolean): Promise<void> {
    this.#naming.abort();
    const mine = new AbortController();
    this.#naming = mine;
    this.#set({ place, naming: true });
    const real = await (this.#ports.name ?? placeAt)(place.at, this.#language(), {
      signal: mine.signal,
    }).catch(() => undefined);
    if (mine.signal.aborted || this.state().place?.id !== place.id) return;
    // The name of another thing beside it is part of the address, unless it is the thing itself.
    const lines = real
      ? [...new Set([...(real.name === place.name ? [] : [real.name]), ...real.lines])]
      : [];
    const full: MapPlace = {
      ...place,
      name: named || !real ? place.name : real.name,
      address: (named ? lines : (real?.lines ?? [])).join(', '),
      lines: named ? lines : (real?.lines ?? []),
    };
    const recent = named
      ? [full, ...without(this.state().recent, full.id)].slice(0, RECENT)
      : this.state().recent;
    this.#set({ place: full, naming: false, recent });
    this.#keep();
  }
  closePlace(): void {
    this.#naming.abort();
    if (this.state().place) this.#set({ place: null, naming: false });
  }
  isSaved(place: MapPlace): boolean {
    return this.state().saved.some((one) => one.id === place.id);
  }
  toggleSaved(place: MapPlace): void {
    const { saved } = this.state();
    this.#set({ saved: this.isSaved(place) ? without(saved, place.id) : [place, ...saved] });
    this.#keep();
  }
  forgetRecent(): void {
    this.#set({ recent: [] });
    this.#keep();
  }
  copy(place: MapPlace): void {
    const [x, y] = place.at;
    this.#ports.copy?.([place.name, ...place.lines, `${y.toFixed(6)}, ${x.toFixed(6)}`].join('\n'));
  }

  /** Asks where this computer is, and goes there. */
  async locate(show = true): Promise<Position | null> {
    const { locate } = this.#ports;
    if (!locate || this.state().locating) return this.state().here;
    this.#set({ locating: true, locateFailed: false });
    const here = (await locate().catch(() => undefined)) ?? null;
    this.#set({ locating: false, locateFailed: here === null, here: here ?? this.state().here });
    // Closer than it is known would only pretend.
    if (here && show)
      this.#go({
        center: here.at,
        zoom: Math.min(CLOSE, Math.max(6, 24 - Math.log2(Math.max(40, here.accuracy) * 4))),
      });
    return here;
  }

  startDirections(to: Stop | null = this.state().place): void {
    const mode = this.state().directions?.mode ?? 'drive';
    const avoidBorders = this.state().directions?.avoidBorders ?? true;
    const from: Stop | null = this.canLocate && to !== 'here' ? 'here' : null;
    this.#set({
      directions: {
        from,
        to,
        mode,
        avoidBorders,
        routes: [],
        chosen: null,
        finding: false,
        trouble: null,
      },
      query: '',
      found: [],
    });
    void this.route();
  }
  #direct(next: Partial<Directions>): void {
    const { directions } = this.state();
    if (directions) this.#set({ directions: { ...directions, ...next } });
  }
  setStop(end: 'from' | 'to', stop: Stop | null): void {
    this.#direct({ [end]: stop });
    void this.route();
  }
  swapStops(): void {
    const { directions } = this.state();
    if (!directions) return;
    this.#direct({ from: directions.to, to: directions.from });
    void this.route();
  }
  setMode(mode: RouteMode): void {
    this.#direct({ mode });
    void this.route();
  }
  setAvoidBorders(avoidBorders: boolean): void {
    this.#direct({ avoidBorders });
    void this.route();
  }
  chooseRoute(id: string): void {
    this.#direct({ chosen: id });
  }
  /** Looks close at one turn of the way. */
  showStep(at: LngLat): void {
    this.#go({ center: at, zoom: 17.2 });
  }
  closeDirections(): void {
    this.#routing.abort();
    this.#set({ directions: null });
  }
  async #where(stop: Stop): Promise<LngLat | undefined> {
    if (stop !== 'here') return stop.at;
    return (this.state().here ?? (await this.locate(false)))?.at;
  }
  /** Finds the ways between the two ends, once both are there. */
  async route(): Promise<void> {
    this.#routing.abort();
    const mine = new AbortController();
    this.#routing = mine;
    const { directions } = this.state();
    if (!directions?.from || !directions.to) {
      this.#direct({ routes: [], chosen: null, finding: false, trouble: null });
      return;
    }
    this.#direct({ finding: true, trouble: null, routes: [], chosen: null });
    try {
      const [from, to] = [await this.#where(directions.from), await this.#where(directions.to)];
      if (mine.signal.aborted) return;
      if (!from || !to) {
        // Without a place of its own the person says where to start.
        this.#direct({
          finding: false,
          ...(directions.from === 'here' ? { from: null } : { to: null }),
        });
        return;
      }
      const { mode, avoidBorders } = directions;
      const routes = await (this.#ports.route ?? findRoutes)([from, to], mode, {
        signal: mine.signal,
        avoidBorders,
      });
      if (mine.signal.aborted) return;
      const [best] = routes;
      this.#direct({
        routes,
        chosen: best?.id ?? null,
        finding: false,
        trouble: best ? null : 'none',
      });
      if (best) this.#fit(routes.flatMap((one) => one.points));
    } catch {
      if (!mine.signal.aborted) this.#direct({ finding: false, trouble: 'failed' });
    }
  }

  dispose(): void {
    clearTimeout(this.#typing);
    clearTimeout(this.#saving);
    for (const one of [this.#search, this.#naming, this.#routing]) one.abort();
    this.#write();
  }
}
