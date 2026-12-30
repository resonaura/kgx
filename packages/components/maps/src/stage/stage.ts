/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { GeoJSONSource, Map as LibraryMap, MapGeoJSONFeature } from 'maplibre-gl';
import type { MapHost, MapScreen } from '../library.js';
import { composeStyle, type MapDepth, type MapLook } from '../style/compose.js';
import { overlayData, NO_OVERLAY, type LngLat, type MapOverlay } from '../style/overlay.js';
import { Glide } from './glide.js';
import { PictureBook, type DrawPicture } from './pictures.js';

export interface MapCamera {
  readonly center: LngLat;
  readonly zoom: number;
  /** Degrees that the top of the map is turned away from the north. */
  readonly bearing: number;
  /** Degrees that the map leans back. */
  readonly pitch: number;
}
/** Room that panels take at the edges: the middle of the map is the middle of what is left. */
export interface MapInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}
export interface MapPoint {
  readonly x: number;
  readonly y: number;
}
/** What lies under a point: a mark that was put there, a way, or a place of the map itself. */
export type MapHit =
  | { readonly on: 'pin' | 'line'; readonly id: string }
  | {
      readonly on: 'place';
      readonly name: string;
      readonly at: LngLat;
      readonly words: readonly string[];
    };
export interface StageOptions {
  readonly host: MapHost;
  readonly surface: unknown;
  readonly look: MapLook;
  readonly camera: MapCamera;
  readonly size: MapSize;
  readonly draw?: DrawPicture;
  readonly report: (error: unknown) => void;
}
export interface MapSize {
  readonly width: number;
  readonly height: number;
  /** Pixels in a point. */
  readonly ratio: number;
}

export const MIN_ZOOM = 0.6;
export const MAX_ZOOM = 20;
const MAX_PITCH = 75;
const LEANS: Readonly<Record<MapDepth, number>> = { '2d': 0, '3d': 55, terrain: 65 };
const LANDED = ['imagery', 'water', 'park', 'landcover'];

const textOf = (feature: MapGeoJSONFeature, key: string): string | undefined => {
  const value: unknown = feature.properties[key];
  return typeof value === 'string' && value !== '' ? value : undefined;
};

/** One map: what it shows, where it looks from, and what a person does with it. */
/** The smallest box around places on the flat map of the world, whose sides are 1. */
export function boxOf(places: readonly LngLat[]): {
  readonly center: LngLat;
  readonly across: number;
  readonly down: number;
} {
  const flat = (latitude: number): number =>
    0.5 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / (2 * Math.PI);
  const xs = places.map(([longitude]) => longitude / 360 + 0.5);
  const ys = places.map(([, latitude]) => flat(latitude));
  const ends = (all: readonly number[]): readonly [number, number] =>
    all.reduce<[number, number]>(
      ([least, most], one) => [Math.min(least, one), Math.max(most, one)],
      [Infinity, -Infinity],
    );
  const [[west, east], [north, south]] = [ends(xs), ends(ys)];
  const middle = (north + south) / 2;
  return {
    center: [
      ((west + east) / 2 - 0.5) * 360,
      (Math.atan(Math.sinh((0.5 - middle) * 2 * Math.PI)) * 180) / Math.PI,
    ],
    across: east - west,
    down: south - north,
  };
}

export class MapStage {
  readonly #map: LibraryMap;
  readonly #screen: MapScreen;
  readonly #pictures: PictureBook;
  readonly #glide: Glide;
  readonly #listeners = new Set<() => void>();
  readonly #report: (error: unknown) => void;
  #size: MapSize;
  #insets: MapInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  #look: MapLook;
  #overlay: MapOverlay = NO_OVERLAY;
  #still = false;

  constructor({ host, surface, look, camera, size, draw, report }: StageOptions) {
    this.#size = size;
    this.#look = look;
    this.#report = report;
    this.#map = new host.library.Map({
      container: host.box(() => this.#size),
      style: composeStyle(look, NO_OVERLAY),
      center: [camera.center[0], camera.center[1]],
      zoom: camera.zoom,
      bearing: camera.bearing,
      pitch: camera.pitch,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      maxPitch: MAX_PITCH,
      pixelRatio: size.ratio,
      // Whoever shows the map says what is done with it, and how it is credited.
      interactive: false,
      attributionControl: false,
      trackResize: false,
      validateStyle: false,
      fadeDuration: 180,
      canvasContextAttributes: { antialias: true, powerPreference: 'high-performance' },
    });
    this.#screen = host.screen(this.#map, surface);
    this.#pictures = new PictureBook(this.#map, host, () => this.#size.ratio, draw);
    this.#glide = new Glide((by) => this.#map.panBy([by.x, by.y], { duration: 0 }));
    this.#map.on('render', () => this.#screen.show());
    this.#map.on('move', this.#tell);
    this.#map.on('error', ({ error }) => this.#report(error));
  }

  readonly #tell = (): void => {
    for (const listener of this.#listeners) listener();
  };
  /** Is told whenever the camera moves. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };

  camera(): MapCamera {
    const { lng, lat } = this.#map.getCenter();
    return {
      center: [lng, lat],
      zoom: this.#map.getZoom(),
      bearing: this.#map.getBearing(),
      pitch: this.#map.getPitch(),
    };
  }
  /** The corners of what is seen: west, south, east, north. */
  bounds(): readonly [number, number, number, number] {
    const all = this.#map.getBounds();
    return [all.getWest(), all.getSouth(), all.getEast(), all.getNorth()];
  }
  /** Metres that one point of the screen is wide in the middle of the map. */
  scale(): number {
    const { lat } = this.#map.getCenter();
    return (40_075_016.7 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** this.#map.getZoom());
  }
  project([longitude, latitude]: LngLat): MapPoint {
    const { x, y } = this.#map.project([longitude, latitude]);
    return { x, y };
  }
  unproject({ x, y }: MapPoint): LngLat {
    const { lng, lat } = this.#map.unproject([x, y]);
    return [lng, lat];
  }

  resize(size: MapSize): void {
    const { ratio, width, height } = this.#size;
    if (ratio === size.ratio && width === size.width && height === size.height) return;
    this.#size = size;
    if (ratio !== size.ratio) this.#map.setPixelRatio(size.ratio);
    else this.#map.resize();
  }
  /** Motion is left out for a person who asked for less of it. */
  setStill(still: boolean): void {
    this.#still = still;
  }
  setInsets(insets: MapInsets): void {
    this.#insets = insets;
    this.#map.easeTo({ padding: { ...insets }, duration: this.#still ? 0 : 260 });
  }

  setLook(look: MapLook): void {
    const before = this.#look;
    if (JSON.stringify(before) === JSON.stringify(look)) return;
    this.#look = look;
    this.#map.setStyle(composeStyle(look, this.#overlay), { diff: true, validate: false });
    if (before.dark !== look.dark || before.ground !== look.ground) this.#pictures.clear();
    if (before.depth === look.depth) return;
    const pitch = LEANS[look.depth];
    this.#map.easeTo({ pitch, duration: this.#still ? 0 : 700 });
  }
  setOverlay(overlay: MapOverlay): void {
    if (overlay === this.#overlay) return;
    this.#overlay = overlay;
    const data = overlayData(overlay);
    const put = (): void => {
      for (const [name, features] of Object.entries(data))
        this.#map.getSource<GeoJSONSource>(name)?.setData(features);
    };
    if (this.#map.getSource('overlay-pins')) put();
    else
      this.#map.once('style.load', () => {
        if (this.#overlay === overlay) put();
      });
  }
  /** Pictures of marks have changed and are drawn anew. */
  redrawPictures(): void {
    this.#pictures.clear();
  }

  /** Goes to a place in an arc, the way one would fly there. */
  fly(to: Partial<MapCamera>): void {
    this.#glide.stop();
    const { center, ...rest } = to;
    const goal = { ...rest, ...(center ? { center: { lng: center[0], lat: center[1] } } : {}) };
    if (this.#still) this.#map.jumpTo(goal);
    else this.#map.flyTo({ ...goal, curve: 1.32, speed: 1.6, maxDuration: 3200 });
  }
  /** Shows all of these places at once. */
  fit(places: readonly LngLat[], roomPx = 60): void {
    if (places.length === 0) return;
    const { width, height } = this.#size;
    const { top, right, bottom, left } = this.#insets;
    const { center, across, down } = boxOf(places);
    // The library fits a box to the whole map, and not to what the panels leave of it.
    const zoom = Math.min(
      Math.log2(Math.max(80, width - left - right - roomPx * 2) / (512 * Math.max(across, 1e-9))),
      Math.log2(Math.max(80, height - top - bottom - roomPx * 2) / (512 * Math.max(down, 1e-9))),
    );
    this.fly({ center, zoom: Math.max(MIN_ZOOM, Math.min(16.5, zoom)) });
  }

  /** Follows the hand. */
  drag(by: MapPoint, atMs: number): void {
    this.#map.panBy([-by.x, -by.y], { duration: 0 });
    this.#glide.feel({ x: -by.x, y: -by.y }, atMs);
  }
  /** A step to one side, as with the keys. */
  slide(by: MapPoint): void {
    this.#glide.stop();
    this.#map.panBy([-by.x, -by.y], { duration: this.#still ? 0 : 160 });
  }
  /** The hand is on the map: whatever moved on its own stops. */
  hold(): void {
    this.#glide.stop();
    this.#map.stop();
  }
  /** The hand has left, and the map goes on with its speed until that is spent. */
  release(atMs: number): void {
    if (!this.#still) this.#glide.go(atMs);
  }
  turn(byDegrees: number, leanDegrees: number): void {
    this.#map.jumpTo({
      bearing: this.#map.getBearing() + byDegrees,
      pitch: Math.max(0, Math.min(MAX_PITCH, this.#map.getPitch() + leanDegrees)),
    });
  }
  /** Comes closer to what is under a point, or to the middle. Small steps follow the fingers. */
  zoomBy(levels: number, around?: MapPoint, smoothMs = 0): void {
    this.#glide.stop();
    const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.#goal(smoothMs) + levels));
    this.#zoomGoal = { zoom, until: performance.now() + smoothMs };
    this.#map.easeTo({
      zoom,
      duration: this.#still ? 0 : smoothMs,
      ...(around ? { around: this.#map.unproject([around.x, around.y]) } : {}),
      easing: (part) => 1 - (1 - part) ** 3,
    });
  }
  #zoomGoal = { zoom: 0, until: 0 };
  /** Clicks of a wheel add up although the map is still on its way. */
  #goal(smoothMs: number): number {
    const { zoom, until } = this.#zoomGoal;
    return smoothMs > 0 && performance.now() < until ? zoom : this.#map.getZoom();
  }
  /** North is up again, and the map lies as its depth asks. */
  straighten(): void {
    this.#map.easeTo({
      bearing: 0,
      pitch: LEANS[this.#look.depth],
      duration: this.#still ? 0 : 500,
    });
  }

  /** What a person points at. */
  hit({ x, y }: MapPoint): MapHit | undefined {
    if (!this.#map.isStyleLoaded() && !this.#map.getLayer('overlay-pins')) return undefined;
    const near = (layers: readonly string[], by: number): MapGeoJSONFeature | undefined => {
      const there = layers.filter((id) => this.#map.getLayer(id) !== undefined);
      if (there.length === 0) return undefined;
      const box: [[number, number], [number, number]] = [
        [x - by, y - by],
        [x + by, y + by],
      ];
      return this.#map.queryRenderedFeatures(box, { layers: there })[0];
    };
    const pin = near(['overlay-pins'], 2);
    const id = pin && textOf(pin, 'id');
    if (id) return { on: 'pin', id };
    const places = this.#map
      .getStyle()
      .layers.map((layer) => layer.id)
      .filter((name) => /^(poi|airport|label)/.test(name));
    const place = near(places, 3);
    const way = near(['overlay-other', 'overlay-other-dots'], 6);
    const wayId = way && textOf(way, 'id');
    if (wayId) return { on: 'line', id: wayId };
    if (!place || LANDED.includes(place.layer.id)) return undefined;
    const name =
      textOf(place, `name:${this.#look.language}`) ??
      textOf(place, `name:${this.#look.language.split('-')[0]}`) ??
      textOf(place, 'name');
    if (!name) return undefined;
    const { geometry } = place;
    const at: LngLat =
      geometry.type === 'Point'
        ? [geometry.coordinates[0] ?? 0, geometry.coordinates[1] ?? 0]
        : this.unproject({ x, y });
    const words = [textOf(place, 'subclass'), textOf(place, 'class')];
    return { on: 'place', name, at, words: words.flatMap((word) => word ?? []) };
  }

  end(): void {
    this.#glide.stop();
    this.#listeners.clear();
    this.#screen.end();
    this.#map.remove();
  }
}
