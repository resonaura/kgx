/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { latLonToWorldPx } from '../weather/tiles.js';
import { drawLabels, labelsOf, type Box, type MapLabel } from './labels.js';
import { paintTile } from './paint.js';
import type { MapPalette } from './palette.js';
import { DEEPEST, parentOf, pictureTile, placeKey, vectorTile, type TilePlace } from './source.js';

export type MapLook = 'explore' | 'satellite' | 'hybrid';
export interface MapCamera {
  lat: number;
  lon: number;
  zoom: number;
}
export interface MapView {
  readonly ctx: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  readonly camera: MapCamera;
  readonly look: MapLook;
  /** Seen from the side, with houses that stand up. */
  readonly tilted: boolean;
  readonly palette: MapPalette;
  readonly language: string;
  /** Spots no name may cover, such as pins. */
  readonly taken?: readonly Box[];
}

export const MIN_ZOOM = 3;
export const MAX_ZOOM = 18;
/** Side of a painted square in points. */
const SQUARE = 512;
/** Room above a square for houses that stand taller than its edge. */
const ABOVE = 96;
const TILT = 0.72;
/** Painting takes a while, so a frame paints only a few squares and the rest follow. */
const PAINT_MS = 10;

/** Where a place lies on the canvas. */
export function projector(
  view: Pick<MapView, 'width' | 'height' | 'camera' | 'tilted'>,
): (lat: number, lon: number) => { readonly x: number; readonly y: number } {
  const { camera, width, height, tilted } = view;
  const center = latLonToWorldPx(camera.lat, camera.lon, camera.zoom);
  return (lat, lon) => {
    const at = latLonToWorldPx(lat, lon, camera.zoom);
    return {
      x: width / 2 + at.x - center.x,
      y: height / 2 + (at.y - center.y) * (tilted ? TILT : 1),
    };
  };
}
/** How far a drag over the canvas moves the map: up and down it goes further when tilted. */
export const downScale = (tilted: boolean): number => (tilted ? 1 / TILT : 1);

type Surface = OffscreenCanvas | HTMLCanvasElement;
const painted = new Map<string, Surface>();
const PAINTED_ROOM = 36;

function newSurface(width: number, height: number): Surface | undefined {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  if (typeof document === 'undefined') return undefined;
  const made = document.createElement('canvas');
  made.width = width;
  made.height = height;
  return made;
}

const density = (): number => Math.min(2, Math.max(1, Math.ceil(globalThis.devicePixelRatio || 1)));

/** One square of the map, painted at most once for a palette and an angle. */
function squareOf(
  place: TilePlace,
  view: MapView,
  mayPaint: () => boolean,
): Surface | 'later' | undefined {
  const { palette, tilted } = view;
  const key = `${palette.key}|${tilted}|${density()}|${placeKey(place)}`;
  const ready = painted.get(key);
  if (ready) {
    painted.delete(key);
    painted.set(key, ready);
    return ready;
  }
  const source = parentOf(place, Math.max(0, place.z - DEEPEST));
  const tile = vectorTile(source);
  if (!tile) return undefined;
  if (!mayPaint()) return 'later';
  const above = tilted ? ABOVE : 0;
  const surface = newSurface(SQUARE * density(), (SQUARE + above) * density());
  const ctx = surface?.getContext('2d') as CanvasRenderingContext2D | null | undefined;
  if (!surface || !ctx) return undefined;
  const parts = 2 ** (place.z - source.z);
  const side = SQUARE * parts;
  ctx.scale(density(), density());
  ctx.translate(
    -(place.x - source.x * parts) * SQUARE,
    above - (place.y - source.y * parts) * SQUARE,
  );
  const zoom = place.z + 1;
  const metre = tilted && zoom >= 15 ? 2 ** (zoom - 17) * 0.9 : undefined;
  paintTile({ ctx, tile, palette, zoom, side, ...(metre === undefined ? {} : { metre }) });
  painted.set(key, surface);
  for (const oldest of painted.keys()) {
    if (painted.size <= PAINTED_ROOM) break;
    painted.delete(oldest);
  }
  return surface;
}

const named = new WeakMap<object, Map<string, readonly MapLabel[]>>();
function namesOf(place: TilePlace, zoom: number, language: string): readonly MapLabel[] {
  const tile = vectorTile(place);
  if (!tile) return [];
  const step = Math.floor(zoom * 2) / 2;
  const key = `${step}|${language}`;
  const kept = named.get(tile) ?? new Map<string, readonly MapLabel[]>();
  named.set(tile, kept);
  const found = kept.get(key) ?? labelsOf(tile, place, step, language);
  kept.set(key, found);
  return found;
}

interface Placed {
  readonly place: TilePlace;
  readonly x: number;
  readonly y: number;
}
/** The squares that cover the canvas, `side` points wide each, from the far ones to the near. */
function cover(view: MapView, z: number, side: number): readonly Placed[] {
  const { camera, width, height, tilted } = view;
  const count = 2 ** z;
  const world = latLonToWorldPx(camera.lat, camera.lon, camera.zoom);
  const tall = tilted ? height / TILT : height;
  const left = world.x - width / 2;
  const top = world.y - tall / 2;
  const all: Placed[] = [];
  const lastY = Math.min(count - 1, Math.floor((top + tall + (tilted ? ABOVE : 0)) / side));
  for (let y = Math.max(0, Math.floor(top / side)); y <= lastY; y += 1)
    for (let x = Math.floor(left / side); x <= Math.floor((left + width) / side); x += 1)
      all.push({
        place: { z, x: ((x % count) + count) % count, y },
        x: x * side - left,
        y: y * side - top,
      });
  return all;
}

/** Draws the ground of the map. Answers true when more can be painted in the next frame. */
export function drawMap(view: MapView): boolean {
  const { ctx, width, height, camera, look, tilted, palette } = view;
  ctx.save();
  ctx.fillStyle = palette.land;
  ctx.fillRect(0, 0, width, height);
  const began = performance.now();
  let more = false;
  if (tilted) ctx.scale(1, TILT);
  if (look === 'explore') {
    const z = Math.max(0, Math.min(MAX_ZOOM - 1, Math.round(camera.zoom) - 1));
    const side = 256 * 2 ** (camera.zoom - z);
    const grown = side / SQUARE;
    const above = tilted ? ABOVE : 0;
    for (const { place, x, y } of cover(view, z, side)) {
      const own = squareOf(place, view, () => performance.now() - began < PAINT_MS);
      if (own === 'later') more = true;
      if (own !== undefined && own !== 'later') {
        // Half a point more, or the paper shows through between two squares.
        ctx.drawImage(own, x, y - above * grown, side + 0.5, (SQUARE + above) * grown + 0.5);
        continue;
      }
      standIn(view, place, { x, y, side });
    }
  } else {
    const z = Math.max(1, Math.min(MAX_ZOOM, Math.ceil(camera.zoom + density() - 1.4)));
    const side = 256 * 2 ** (camera.zoom - z);
    for (const { place, x, y } of cover(view, z, side)) pictureAt(ctx, place, { x, y, side });
  }
  ctx.restore();
  if (look !== 'satellite') drawNames(view);
  return more;
}

interface Spot {
  readonly x: number;
  readonly y: number;
  readonly side: number;
}
/** Until a square is painted a larger one from further away stands in for it. */
function standIn(view: MapView, place: TilePlace, spot: Spot): void {
  for (let depth = 1; depth <= 5 && depth <= place.z; depth += 1) {
    const up = parentOf(place, depth);
    const found = painted.get(`${view.palette.key}|${view.tilted}|${density()}|${placeKey(up)}`);
    if (!found) continue;
    const parts = 2 ** depth;
    const size = (SQUARE * density()) / parts;
    const above = view.tilted ? ABOVE * density() : 0;
    view.ctx.drawImage(
      found,
      (place.x - up.x * parts) * size,
      above + (place.y - up.y * parts) * size,
      size,
      size,
      spot.x,
      spot.y,
      spot.side + 0.5,
      spot.side + 0.5,
    );
    return;
  }
}
function pictureAt(ctx: CanvasRenderingContext2D, place: TilePlace, spot: Spot): void {
  for (let depth = 0; depth <= 4 && depth <= place.z; depth += 1) {
    const up = parentOf(place, depth);
    const found = pictureTile(up);
    if (!found) continue;
    const parts = 2 ** depth;
    const size = found.width / parts;
    const [x, y] = [(place.x - up.x * parts) * size, (place.y - up.y * parts) * size];
    ctx.drawImage(found, x, y, size, size, spot.x, spot.y, spot.side + 0.5, spot.side + 0.5);
    return;
  }
}

function drawNames(view: MapView): void {
  const { ctx, width, height, camera, palette, tilted, language } = view;
  const z = Math.max(0, Math.min(DEEPEST, Math.floor(camera.zoom) - 1));
  const side = 256 * 2 ** (camera.zoom - z);
  const world = 256 * 2 ** camera.zoom;
  const center = latLonToWorldPx(camera.lat, camera.lon, camera.zoom);
  const flat = tilted ? TILT : 1;
  const names = cover(view, z, side).flatMap((one) => [
    ...namesOf(one.place, camera.zoom, language),
  ]);
  drawLabels(
    {
      ctx,
      palette,
      width,
      height,
      toCanvas: (x, y) => ({
        x: width / 2 + x * world - center.x,
        y: height / 2 + (y * world - center.y) * flat,
      }),
    },
    names,
    view.taken ?? [],
  );
}
