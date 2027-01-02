/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { GeoJSONSource, Map as LibraryMap, MapGeoJSONFeature } from 'maplibre-gl';
import type { MapHost, MapScreen } from '../library.js';
import { composeStyle, type MapDepth, type MapLook } from '../style/compose.js';
import { overlayData, NO_OVERLAY, type LngLat, type MapOverlay } from '../style/overlay.js';
import { Glide } from './glide.js';
import { PictureBook, type DrawPicture } from './pictures.js';
import { animateMapZoomAround, applyMapZoomAround } from './zoom.js';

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
  #pendingFrame: ReturnType<typeof setTimeout> | number | undefined;
  #cancelZoomAnim: (() => void) | undefined;
  #pendingPanX = 0;
  #pendingPanY = 0;
  #pendingTurnDeg = 0;
  #pendingLeanDeg = 0;
  #pendingZoomDelta = 0;
  #pendingRotDeg = 0;
  #pendingAround: MapPoint | undefined;
  #insets: MapInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  #look: MapLook;
  #overlay: MapOverlay = NO_OVERLAY;
  #still = false;
  #motionRatioActive = false;
  #settleRatioTimer: ReturnType<typeof setTimeout> | undefined;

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
      fadeDuration: 80,
      // Keep warm vector tiles cached across pans while staying memory-friendly.
      maxTileCacheZoomLevels: 4,
      canvasContextAttributes: { antialias: true, powerPreference: 'high-performance' },
    });
    this.#screen = host.screen(this.#map, surface);
    this.#pictures = new PictureBook(
      this.#map,
      host,
      () => this.#size.ratio,
      () => this.#look.dark,
      draw,
    );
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
    if (!this.#motionRatioActive && ratio !== size.ratio) this.#map.setPixelRatio(size.ratio);
    else this.#map.resize();
  }

  /**
   * Adaptively lowers offscreen pixel ratio to `1.0` during continuous pan/zoom gestures on large
   * HiDPI maps (cutting GPU fill & pixel-upload traffic ~2.8×) and restores crisp native DPR
   * immediately when motion settles.
   */
  #enterFastMotion(): void {
    if (this.#size.ratio <= 1.15 || this.#size.width * this.#size.height < 260_000) return;
    if (!this.#motionRatioActive) {
      this.#motionRatioActive = true;
      this.#map.setPixelRatio(1);
    }
    clearTimeout(this.#settleRatioTimer);
    this.#settleRatioTimer = setTimeout(() => {
      this.#settleRatioTimer = undefined;
      if (!this.#motionRatioActive) return;
      this.#motionRatioActive = false;
      this.#map.setPixelRatio(this.#size.ratio);
    }, 150);
  }

  /** Coalesces high-frequency 120Hz+ trackpad/pointer deltas into one smooth WebGL2 render per frame. */
  #scheduleGestureFlush(): void {
    this.#enterFastMotion();
    if (this.#pendingFrame !== undefined) return;
    const flush = (): void => {
      this.#pendingFrame = undefined;
      const panX = this.#pendingPanX;
      const panY = this.#pendingPanY;
      const turn = this.#pendingTurnDeg;
      const lean = this.#pendingLeanDeg;
      const zoomDelta = this.#pendingZoomDelta;
      const rot = this.#pendingRotDeg;
      const around = this.#pendingAround;
      this.#pendingPanX = 0;
      this.#pendingPanY = 0;
      this.#pendingTurnDeg = 0;
      this.#pendingLeanDeg = 0;
      this.#pendingZoomDelta = 0;
      this.#pendingRotDeg = 0;
      this.#pendingAround = undefined;

      if (panX !== 0 || panY !== 0) {
        this.#map.panBy([panX, panY], { duration: 0 });
      }
      if (turn !== 0 || lean !== 0) {
        this.#map.jumpTo({
          bearing: this.#map.getBearing() + turn,
          pitch: Math.max(0, Math.min(MAX_PITCH, this.#map.getPitch() + lean)),
        });
      }
      if (zoomDelta !== 0 || rot !== 0) {
        const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.#map.getZoom() + zoomDelta));
        const bearing =
          Math.abs(rot) > 0.001 ? this.#map.getBearing() - rot : this.#map.getBearing();
        applyMapZoomAround(this.#map, zoom, bearing, around);
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      this.#pendingFrame = requestAnimationFrame(flush);
    } else {
      this.#pendingFrame = setTimeout(flush, 12);
    }
  }

  #stopZoomAnim(): void {
    this.#cancelZoomAnim?.();
    this.#cancelZoomAnim = undefined;
  }

  #cancelGestureFlush(): void {
    this.#stopZoomAnim();
    if (this.#pendingFrame !== undefined) {
      if (typeof cancelAnimationFrame === 'function' && typeof this.#pendingFrame === 'number') {
        cancelAnimationFrame(this.#pendingFrame);
      } else {
        clearTimeout(this.#pendingFrame);
      }
      this.#pendingFrame = undefined;
    }
    this.#pendingPanX = 0;
    this.#pendingPanY = 0;
    this.#pendingTurnDeg = 0;
    this.#pendingLeanDeg = 0;
    this.#pendingZoomDelta = 0;
    this.#pendingRotDeg = 0;
    this.#pendingAround = undefined;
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
    this.#stopZoomAnim();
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
    this.#stopZoomAnim();
    this.#pendingPanX -= by.x;
    this.#pendingPanY -= by.y;
    this.#scheduleGestureFlush();
    this.#glide.feel({ x: -by.x, y: -by.y }, atMs);
  }
  /** Two-finger trackpad pan without mouse drag inertia (the trackpad provides its own momentum). */
  pan(by: MapPoint): void {
    this.#glide.stop();
    this.#stopZoomAnim();
    this.#pendingPanX -= by.x;
    this.#pendingPanY -= by.y;
    this.#scheduleGestureFlush();
  }
  /** A step to one side, as with the keys. */
  slide(by: MapPoint): void {
    this.#glide.stop();
    this.#cancelGestureFlush();
    this.#map.panBy([-by.x, -by.y], { duration: this.#still ? 0 : 160 });
  }
  /** The hand is on the map: whatever moved on its own stops. */
  hold(): void {
    this.#glide.stop();
    this.#cancelGestureFlush();
    this.#map.stop();
  }
  /** The hand has left, and the map goes on with its speed until that is spent. */
  release(atMs: number): void {
    if (!this.#still) {
      this.#glide.go(atMs);
    }
  }
  turn(byDegrees: number, leanDegrees: number): void {
    this.#glide.stop();
    this.#pendingTurnDeg += byDegrees;
    this.#pendingLeanDeg += leanDegrees;
    this.#scheduleGestureFlush();
  }
  /** Simultaneous cursor-anchored pinch-to-zoom and two-finger rotation matching Apple Maps. */
  pinch(scaleDelta: number, rotationDegrees: number, around?: MapPoint): void {
    this.#glide.stop();
    this.#stopZoomAnim();
    this.#pendingZoomDelta += Math.log2(Math.max(0.2, 1 + scaleDelta * 1.35));
    this.#pendingRotDeg += rotationDegrees;
    if (around) this.#pendingAround = around;
    this.#scheduleGestureFlush();
  }
  /** Comes closer to what is under a point, or to the middle. Small steps follow the fingers. */
  zoomBy(levels: number, around?: MapPoint, smoothMs = 0): void {
    this.#glide.stop();
    this.#stopZoomAnim();
    const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.#goal(smoothMs) + levels));
    this.#zoomGoal = { zoom, until: performance.now() + smoothMs };
    this.#cancelZoomAnim = animateMapZoomAround(
      this.#map,
      zoom,
      around,
      this.#still ? 0 : smoothMs,
    );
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
    clearTimeout(this.#settleRatioTimer);
    this.#settleRatioTimer = undefined;
    this.#cancelGestureFlush();
    this.#glide.stop();
    this.#listeners.clear();
    try {
      this.#map.remove();
    } finally {
      this.#screen.end();
    }
  }
}
