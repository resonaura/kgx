/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MapStage } from '@kgx/maps';
import { sampleTile, smoothstep } from '../live/noise.js';
import { canvasPxToLatLon } from '../tiles.js';
import type { WeatherSnapshot } from '../types.js';

export type MapProjector = Pick<MapStage, 'unproject' | 'project' | 'camera'>;
export type OverlayCanvas = HTMLCanvasElement | OffscreenCanvas;

export function makeScratchCanvas(w: number, h: number): OverlayCanvas | null {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  return null;
}

/**
 * Evaluates seamless drifting cloud cover in spherical `(lon, lat)` coordinates so moving cloud
 * bands stay anchored to Earth across pans, zooms, and 3D globe rotation.
 */
export function sampleGeoCloudAlpha(
  lon: number,
  lat: number,
  macro: Float32Array,
  detail: Float32Array,
  timePhase: number,
  windU: number,
  windV: number,
  localBias: number,
  zoom: number,
): number {
  const absLat = Math.abs(lat);
  const zonalFlow = absLat > 26 && absLat < 68 ? 1.0 : -0.65;
  const driftLon = timePhase * (1.85 * zonalFlow + windU * 0.75);
  const driftLat = timePhase * (0.45 * Math.sin((lon * Math.PI) / 90) + windV * 0.55);

  const scale = zoom < 3.5 ? 0.58 : zoom < 6.5 ? 0.92 : 1.55;
  const sx = (lon - driftLon) * scale;
  const sy = (lat - driftLat) * scale * 1.15;

  const warp = sampleTile(detail, sx * 0.62 + 19.3, sy * 0.62 + 7.1) * 14.0;
  const n1 = sampleTile(macro, sx * 0.85 + warp, sy * 0.85 - warp * 0.45);
  const n2 = sampleTile(detail, sx * 1.95 - timePhase * 2.6, sy * 1.95 + timePhase * 0.9);
  const belt =
    0.06 * Math.exp(-Math.pow((absLat - 48) / 18, 2)) +
    0.05 * Math.exp(-Math.pow(absLat / 12, 2));
  const density = n1 * 0.66 + n2 * 0.34 + belt + localBias;
  const threshold = zoom < 4 ? 0.47 : 0.44;
  return smoothstep(threshold, threshold + 0.36, density);
}

/** Projects a canvas pixel to `(lon, lat)`, returning `null` for outer space outside a 3D globe. */
export function unprojectCanvas(
  cx: number,
  cy: number,
  width: number,
  height: number,
  snapshot: WeatherSnapshot,
  zoom: number,
  stage: MapProjector | undefined,
  globeMode: boolean,
  cellTol: number,
): readonly [lon: number, lat: number] | null {
  if (stage) {
    try {
      const [lon, lat] = stage.unproject({ x: cx, y: cy });
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) > 85.5) return null;
      if (globeMode) {
        const back = stage.project([lon, lat]);
        if (
          !Number.isFinite(back.x) ||
          !Number.isFinite(back.y) ||
          Math.hypot(back.x - cx, back.y - cy) > cellTol
        ) {
          return null;
        }
      }
      return [lon, lat];
    } catch {
      return null;
    }
  }
  const { latitude: cLat, longitude: cLon } = snapshot.location;
  const geo = canvasPxToLatLon(cx, cy, cLat, cLon, zoom, width, height);
  return [geo.lon, geo.lat];
}
