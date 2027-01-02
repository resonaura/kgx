/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { cloudFields, smoothstep } from './live/noise.js';
import { makeScratchCanvas, sampleGeoCloudAlpha, unprojectCanvas, type MapProjector, type OverlayCanvas } from './map/clouds.js';
import type { MapLayerKind, SpatialGrid, WeatherSnapshot } from './types.js';

export type { MapProjector };

export interface StreamParticle {
  u: number;
  v: number;
  age: number;
  readonly maxAge: number;
}

export interface RadarDrawCache {
  overlayCanvas: OverlayCanvas | null;
  overlayImg: ImageData | null;
}

export const RADAR_LOOP_END = 6.6;

export const createRadarDrawCache = (): RadarDrawCache => ({
  overlayCanvas: null,
  overlayImg: null,
});

export function createStreamParticles(count = 85): StreamParticle[] {
  return Array.from({ length: count }, (_, i) => ({
    u: ((i * 37) % 100) / 100,
    v: ((i * 61) % 100) / 100,
    age: (i % 40) / 40,
    maxAge: 1.4 + (i % 7) * 0.25,
  }));
}

/**
 * Resolves a continuous timeline cursor (`0..6.6`) into keyframe pair `(s0, s1)` and smooth blend `t`.
 * Between `6.0` and `6.6` it smoothly cross-fades from `+12h` back to `Now` so looping never jumps.
 */
export function resolveTimelineBlend(progress: number): {
  readonly s0: number;
  readonly s1: number;
  readonly t: number;
  readonly hourOffset: number;
} {
  const wrapped = ((progress % RADAR_LOOP_END) + RADAR_LOOP_END) % RADAR_LOOP_END;
  if (wrapped >= 6) {
    const raw = (wrapped - 6) / (RADAR_LOOP_END - 6);
    const smooth = raw * raw * (3 - 2 * raw);
    return { s0: 6, s1: 0, t: smooth, hourOffset: (1 - smooth) * 12 };
  }
  const s0 = Math.floor(wrapped);
  const s1 = Math.min(6, s0 + 1);
  const f = wrapped - s0;
  return { s0, s1, t: f * f * (3 - 2 * f), hourOffset: wrapped * 2 };
}

export function sampleBilinear(
  grid: SpatialGrid,
  u: number,
  v: number,
  pick: (cell: SpatialGrid['cells'][number]) => number,
): number {
  const cx = Math.max(0, Math.min(grid.cols - 1, u * (grid.cols - 1)));
  const cy = Math.max(0, Math.min(grid.rows - 1, v * (grid.rows - 1)));
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(grid.cols - 1, x0 + 1);
  const y1 = Math.min(grid.rows - 1, y0 + 1);
  const fx = cx - x0;
  const fy = cy - y0;
  const at = (r: number, c: number) => pick(grid.cells[r * grid.cols + c]!);
  const top = at(y0, x0) * (1 - fx) + at(y0, x1) * fx;
  const bottom = at(y1, x0) * (1 - fx) + at(y1, x1) * fx;
  return top * (1 - fy) + bottom * fy;
}

function lerpAngleDeg(a: number, b: number, t: number): number {
  const diff = ((((b - a) % 360) + 540) % 360) - 180;
  return (a + diff * t + 360) % 360;
}

function radarRgba(mmh: number): readonly [number, number, number, number] {
  if (mmh <= 0.05) return [0, 0, 0, 0];
  if (mmh < 0.45) {
    const f = (mmh - 0.05) / 0.4;
    return [56, 178, 255, Math.round((0.16 + f * 0.36) * 255)];
  }
  if (mmh < 1.8) {
    const f = (mmh - 0.45) / 1.35;
    return [
      Math.round(56 + f * 22),
      Math.round(178 - f * 58),
      255,
      Math.round((0.52 + f * 0.16) * 255),
    ];
  }
  if (mmh < 4.5) {
    const f = (mmh - 1.8) / 2.7;
    return [
      Math.round(78 + f * 78),
      Math.round(120 - f * 38),
      Math.round(255 - f * 8),
      Math.round((0.68 + f * 0.1) * 255),
    ];
  }
  const f = Math.min(1, (mmh - 4.5) / 4);
  return [
    Math.round(156 + f * 78),
    Math.round(82 - f * 12),
    Math.round(247 - f * 75),
    Math.round((0.78 + f * 0.08) * 255),
  ];
}

function thermalRgba(tempC: number): readonly [number, number, number, number] {
  const norm = Math.max(0, Math.min(1, (tempC + 10) / 45));
  const r = Math.round(46 + norm * 206);
  const g = Math.round(134 + Math.sin(norm * Math.PI) * 94);
  const b = Math.round(242 - norm * 172);
  return [r, g, b, 110];
}

function hourlyTempDelta(snapshot: WeatherSnapshot, hourOffset: number): number {
  const hours = snapshot.hourly;
  if (hours.length < 2) return 0;
  const h0 = Math.max(0, Math.min(hours.length - 1, Math.floor(hourOffset)));
  const h1 = Math.min(hours.length - 1, h0 + 1);
  const f = Math.max(0, Math.min(1, hourOffset - h0));
  const interp = hours[h0]!.temperature * (1 - f) + hours[h1]!.temperature * f;
  return interp - hours[0]!.temperature;
}

function paintSmoothFieldOverlay(
  ctx: CanvasRenderingContext2D,
  cache: RadarDrawCache,
  snapshot: WeatherSnapshot,
  layer: 'radar' | 'temperature',
  zoom: number,
  width: number,
  height: number,
  s0: number,
  s1: number,
  t: number,
  hourOffset: number,
  progress: number,
  stage: MapProjector | undefined,
  showClouds: boolean,
  tintRgb: readonly [number, number, number],
  tintAlpha: number,
): void {
  const globeMode = stage !== undefined && zoom < 4.8;
  const ow = globeMode ? 112 : 96;
  const oh = globeMode ? 76 : 64;
  if (!cache.overlayCanvas || cache.overlayCanvas.width !== ow || cache.overlayCanvas.height !== oh) {
    cache.overlayCanvas = makeScratchCanvas(ow, oh);
    cache.overlayImg = null;
  }
  const octx = cache.overlayCanvas?.getContext('2d');
  if (!cache.overlayCanvas || !octx) return;
  if (!cache.overlayImg || cache.overlayImg.width !== ow || cache.overlayImg.height !== oh) {
    cache.overlayImg = octx.createImageData(ow, oh);
  }
  const data = cache.overlayImg.data;
  const grid = snapshot.spatial;
  const { latitude: cLat, longitude: cLon } = snapshot.location;
  const spanLat = Math.max(0.01, grid.spanLatDeg);
  const spanLon = Math.max(0.01, grid.spanLonDeg);
  const windRad = ((snapshot.current.windDirection + 90) * Math.PI) / 180;
  const windCos = Math.cos(windRad);
  const windSin = Math.sin(windRad);
  const advScale = Math.min(0.14, (snapshot.current.windSpeed / 150) * 0.09);
  const advShift = (t - 0.5) * advScale;
  const advU = windCos * advShift;
  const advV = windSin * advShift;
  const tempShift = layer === 'temperature' ? hourlyTempDelta(snapshot, hourOffset) : 0;
  const [macro, detail] = cloudFields();
  const cloudBiasBase = ((snapshot.current.cloudCover ?? 45) / 100 - 0.42) * 0.22;
  const timePhase = progress * 1.15;
  const cellTol = Math.max(width / ow, height / oh) * 1.65;

  // Fast separable projection when stage is flat Mercator (no bearing/pitch/globe); full 2D
  // `stage.unproject` when tilted, rotated, or zoomed out to the 3D globe.
  const cam = stage?.camera();
  const use2dUnproject =
    stage !== undefined &&
    (globeMode || Math.abs(cam?.bearing ?? 0) > 0.1 || Math.abs(cam?.pitch ?? 0) > 0.1);

  let lonByX: Float32Array | null = null;
  let latByY: Float32Array | null = null;
  if (!use2dUnproject) {
    lonByX = new Float32Array(ow);
    latByY = new Float32Array(oh);
    const midY = height * 0.5;
    const midX = width * 0.5;
    for (let px = 0; px < ow; px++) {
      const cx = ((px + 0.5) / ow) * width;
      const g = unprojectCanvas(cx, midY, width, height, snapshot, zoom, stage, false, cellTol);
      lonByX[px] = g ? g[0] : cLon;
    }
    for (let py = 0; py < oh; py++) {
      const cy = ((py + 0.5) / oh) * height;
      const g = unprojectCanvas(midX, cy, width, height, snapshot, zoom, stage, false, cellTol);
      latByY[py] = g ? g[1] : cLat;
    }
  }

  let ptr = 0;
  for (let py = 0; py < oh; py++) {
    const cy = ((py + 0.5) / oh) * height;
    for (let px = 0; px < ow; px++) {
      let lon: number;
      let lat: number;
      if (use2dUnproject) {
        const cx = ((px + 0.5) / ow) * width;
        const g = unprojectCanvas(cx, cy, width, height, snapshot, zoom, stage, globeMode, cellTol);
        if (!g) {
          data[ptr++] = 0;
          data[ptr++] = 0;
          data[ptr++] = 0;
          data[ptr++] = 0;
          continue;
        }
        lon = g[0];
        lat = g[1];
      } else {
        lon = lonByX![px]!;
        lat = latByY![py]!;
      }

      const u0 = (lon - (cLon - spanLon)) / (spanLon * 2);
      const v0 = (cLat + spanLat - lat) / (spanLat * 2);
      const insideGrid = u0 >= -0.05 && u0 <= 1.05 && v0 >= -0.05 && v0 <= 1.05;
      // Soft feather at the boundary of the regional 5×5 Open-Meteo mesh so it blends invisibly.
      const edgeU = 1 - smoothstep(0.36, 0.52, Math.abs(u0 - 0.5));
      const edgeV = 1 - smoothstep(0.36, 0.52, Math.abs(v0 - 0.5));
      const regionalWeight = insideGrid ? edgeU * edgeV : 0;

      // Base atmospheric dark tint over the map/globe (stays strictly inside the globe limb!).
      let outR = tintRgb[0];
      let outG = tintRgb[1];
      let outB = tintRgb[2];
      let outA = tintAlpha;

      if (layer === 'radar') {
        if (showClouds) {
          const localBias = cloudBiasBase * regionalWeight;
          const cloudAmt = sampleGeoCloudAlpha(
            lon,
            lat,
            macro,
            detail,
            timePhase,
            windCos,
            windSin,
            localBias,
            zoom,
          );
          if (cloudAmt > 0.01) {
            const cAlpha = cloudAmt * (globeMode ? 0.56 : 0.42);
            const cR = 192 + Math.round(cloudAmt * 46);
            const cG = 212 + Math.round(cloudAmt * 36);
            const cB = 236 + Math.round(cloudAmt * 19);
            const inv = 1 - cAlpha;
            const nextA = cAlpha + outA * inv;
            if (nextA > 0.001) {
              outR = (cR * cAlpha + outR * outA * inv) / nextA;
              outG = (cG * cAlpha + outG * outA * inv) / nextA;
              outB = (cB * cAlpha + outB * outA * inv) / nextA;
              outA = nextA;
            }
          }
        }
        if (regionalWeight > 0.01) {
          const uA = Math.max(0, Math.min(1, u0 - advU));
          const vA = Math.max(0, Math.min(1, v0 - advV));
          const p0 = sampleBilinear(
            grid,
            uA,
            vA,
            (cell) => cell.futurePrecip[s0] ?? cell.precipitation,
          );
          const p1 = sampleBilinear(
            grid,
            uA,
            vA,
            (cell) => cell.futurePrecip[s1] ?? cell.precipitation,
          );
          const [pr, pg, pb, paByte] = radarRgba(p0 * (1 - t) + p1 * t);
          const pAlpha = (paByte / 255) * regionalWeight;
          if (pAlpha > 0.005) {
            const inv = 1 - pAlpha;
            const nextA = pAlpha + outA * inv;
            outR = (pr * pAlpha + outR * outA * inv) / nextA;
            outG = (pg * pAlpha + outG * outA * inv) / nextA;
            outB = (pb * pAlpha + outB * outA * inv) / nextA;
            outA = nextA;
          }
        }
      } else {
        // Thermal layer: regional Open-Meteo isotherm smoothly blended into global latitude gradient.
        const globalTemp = 27 - Math.abs(lat) * 0.56 + Math.sin((lon * Math.PI) / 90) * 3.5;
        let temp = globalTemp;
        if (regionalWeight > 0.01) {
          const gu = Math.max(0, Math.min(1, u0));
          const gv = Math.max(0, Math.min(1, v0));
          const localTemp =
            sampleBilinear(grid, gu, gv, (cell) => cell.temperature) + tempShift;
          temp = globalTemp * (1 - regionalWeight) + localTemp * regionalWeight;
        }
        const [tr, tg, tb, taByte] = thermalRgba(temp);
        const tAlpha = taByte / 255;
        const inv = 1 - tAlpha;
        const nextA = tAlpha + outA * inv;
        outR = (tr * tAlpha + outR * outA * inv) / nextA;
        outG = (tg * tAlpha + outG * outA * inv) / nextA;
        outB = (tb * tAlpha + outB * outA * inv) / nextA;
        outA = nextA;
      }

      data[ptr++] = Math.max(0, Math.min(255, Math.round(outR)));
      data[ptr++] = Math.max(0, Math.min(255, Math.round(outG)));
      data[ptr++] = Math.max(0, Math.min(255, Math.round(outB)));
      data[ptr++] = Math.max(0, Math.min(255, Math.round(outA * 255)));
    }
  }
  octx.putImageData(cache.overlayImg, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cache.overlayCanvas, 0, 0, width, height);
  ctx.restore();
}

/** Paints one frame of the weather, which lies over the map (2D regional or 3D globe). */
export function drawWeatherMapFrame(
  ctx: CanvasRenderingContext2D,
  options: {
    readonly width: number;
    readonly height: number;
    readonly snapshot: WeatherSnapshot;
    readonly layer: MapLayerKind;
    readonly zoom: number;
    readonly progress: number;
    readonly dt: number;
    readonly reducedMotion: boolean;
    readonly particles: StreamParticle[];
    readonly cache: RadarDrawCache;
    readonly stage?: MapProjector;
    readonly showClouds?: boolean;
    readonly tintRgb?: readonly [number, number, number];
    readonly tintAlpha?: number;
  },
): void {
  const {
    width: w,
    height: h,
    snapshot,
    layer,
    zoom,
    progress,
    dt,
    reducedMotion,
    particles,
    cache,
    stage,
    showClouds = true,
    tintRgb = [10, 22, 42],
    tintAlpha = 0.36,
  } = options;
  const { s0, s1, t, hourOffset } = resolveTimelineBlend(progress);
  ctx.clearRect(0, 0, w, h);

  if (layer === 'radar' || layer === 'temperature') {
    paintSmoothFieldOverlay(
      ctx,
      cache,
      snapshot,
      layer,
      zoom,
      w,
      h,
      s0,
      s1,
      t,
      hourOffset,
      progress,
      stage,
      showClouds,
      tintRgb,
      tintAlpha,
    );
  } else {
    // Wind mode: dark atmospheric veil + subtle drifting cloud wisps + live wind streamlines.
    paintSmoothFieldOverlay(
      ctx,
      cache,
      snapshot,
      'radar',
      zoom,
      w,
      h,
      s0,
      s1,
      t,
      hourOffset,
      progress,
      stage,
      false,
      tintRgb,
      tintAlpha * 0.9,
    );
    const grid = snapshot.spatial;
    const { latitude: cLat, longitude: cLon } = snapshot.location;
    const spanLat = Math.max(0.01, grid.spanLatDeg);
    const spanLon = Math.max(0.01, grid.spanLonDeg);
    const globeMode = stage !== undefined && zoom < 4.8;
    const tol = Math.max(w, h) * 0.04;
    ctx.lineCap = 'round';
    for (const p of particles) {
      const x0 = p.u * w;
      const y0 = p.v * h;
      const geo = unprojectCanvas(x0, y0, w, h, snapshot, zoom, stage, globeMode, tol);
      let dir: number;
      let spd: number;
      if (geo) {
        const [lon, lat] = geo;
        const u0 = (lon - (cLon - spanLon)) / (spanLon * 2);
        const v0 = (cLat + spanLat - lat) / (spanLat * 2);
        const inLocal = u0 >= 0 && u0 <= 1 && v0 >= 0 && v0 <= 1;
        if (inLocal) {
          const d0 = sampleBilinear(
            grid,
            u0,
            v0,
            (cell) => cell.futureWindDir[s0] ?? cell.windDirection,
          );
          const d1 = sampleBilinear(
            grid,
            u0,
            v0,
            (cell) => cell.futureWindDir[s1] ?? cell.windDirection,
          );
          const sp0 = sampleBilinear(
            grid,
            u0,
            v0,
            (cell) => cell.futureWindSpeed[s0] ?? cell.windSpeed,
          );
          const sp1 = sampleBilinear(
            grid,
            u0,
            v0,
            (cell) => cell.futureWindSpeed[s1] ?? cell.windSpeed,
          );
          dir = lerpAngleDeg(d0, d1, t);
          spd = sp0 * (1 - t) + sp1 * t;
        } else {
          // Global circulation: westerlies (270°) in mid-latitudes, trade winds (90°) in tropics.
          const absLat = Math.abs(lat);
          dir = absLat > 26 && absLat < 68 ? 265 + Math.sin(lon * 0.07) * 22 : 95;
          spd = absLat > 26 && absLat < 68 ? 38 : 22;
        }
        const flowRad = ((dir + 90) * Math.PI) / 180;
        const speedNorm = 0.045 + Math.min(0.22, spd / 180);
        const trail = 12 + Math.min(20, spd * 0.45);
        const fade = Math.sin((p.age / p.maxAge) * Math.PI);
        ctx.strokeStyle = `rgba(226, 246, 255, ${(0.18 + fade * 0.62).toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + Math.cos(flowRad) * trail, y0 + Math.sin(flowRad) * trail);
        ctx.stroke();

        if (!reducedMotion) {
          p.u += Math.cos(flowRad) * speedNorm * dt;
          p.v += Math.sin(flowRad) * speedNorm * dt;
          p.age += dt;
        }
      } else if (!reducedMotion) {
        p.age = p.maxAge;
      }

      if (
        !reducedMotion &&
        (p.age >= p.maxAge || p.u < -0.05 || p.u > 1.05 || p.v < -0.05 || p.v > 1.05)
      ) {
        p.u = Math.random();
        p.v = Math.random();
        p.age = 0;
      }
    }
  }
}
