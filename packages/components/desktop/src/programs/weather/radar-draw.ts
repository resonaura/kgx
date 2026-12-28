/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { canvasPxToLatLon, requestMapLabelTile, requestMapTile, visibleMapTiles } from './tiles.js';
import type { MapLayerKind, SpatialGrid, WeatherSnapshot } from './types.js';

export interface StreamParticle {
  u: number;
  v: number;
  age: number;
  readonly maxAge: number;
}

export interface RadarDrawCache {
  key: string;
  baseCanvas: HTMLCanvasElement | null;
  labelCanvas: HTMLCanvasElement | null;
  tilesDrawn: number;
  overlayCanvas: HTMLCanvasElement | null;
  overlayImg: ImageData | null;
}

export const RADAR_LOOP_END = 6.6;

export function createRadarDrawCache(): RadarDrawCache {
  return {
    key: '',
    baseCanvas: null,
    labelCanvas: null,
    tilesDrawn: 0,
    overlayCanvas: null,
    overlayImg: null,
  };
}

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
    return [56, 178, 255, Math.round((0.12 + f * 0.34) * 255)];
  }
  if (mmh < 1.8) {
    const f = (mmh - 0.45) / 1.35;
    return [
      Math.round(56 + f * 22),
      Math.round(178 - f * 58),
      255,
      Math.round((0.46 + f * 0.16) * 255),
    ];
  }
  if (mmh < 4.5) {
    const f = (mmh - 1.8) / 2.7;
    return [
      Math.round(78 + f * 78),
      Math.round(120 - f * 38),
      Math.round(255 - f * 8),
      Math.round((0.62 + f * 0.1) * 255),
    ];
  }
  const f = Math.min(1, (mmh - 4.5) / 4);
  return [
    Math.round(156 + f * 78),
    Math.round(82 - f * 12),
    Math.round(247 - f * 75),
    Math.round((0.72 + f * 0.08) * 255),
  ];
}

function thermalRgba(tempC: number): readonly [number, number, number, number] {
  const norm = Math.max(0, Math.min(1, (tempC + 10) / 45));
  const r = Math.round(46 + norm * 206);
  const g = Math.round(134 + Math.sin(norm * Math.PI) * 94);
  const b = Math.round(242 - norm * 172);
  return [r, g, b, 104];
}

function drawProceduralTerrain(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  seed: number,
  zoomScale: number,
  marineBlue: boolean,
): void {
  ctx.fillStyle = marineBlue ? '#0d5496' : '#1b222c';
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(zoomScale, zoomScale);
  ctx.translate(-width / 2, -height / 2);

  for (let island = 0; island < 3; island++) {
    const cx = width * (0.24 + ((seed * 3.7 + island * 0.37) % 0.65));
    const cy = height * (0.22 + ((seed * 5.3 + island * 0.31) % 0.62));
    const radX = width * (0.22 + ((seed + island * 0.19) % 0.24));
    const radY = height * (0.2 + ((seed * 2 + island * 0.23) % 0.22));
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const noise =
        1 +
        0.22 * Math.sin(a * 3 + seed * 9 + island) +
        0.14 * Math.cos(a * 5 - seed * 6) +
        0.08 * Math.sin(a * 8 + island * 2);
      const px0 = cx + Math.cos(a) * radX * noise;
      const py0 = cy + Math.sin(a) * radY * noise;
      if (i === 0) ctx.moveTo(px0, py0);
      else ctx.lineTo(px0, py0);
    }
    ctx.closePath();
    ctx.fillStyle = marineBlue ? 'rgba(26, 114, 180, 0.52)' : 'rgba(46, 54, 66, 0.88)';
    ctx.fill();
    ctx.strokeStyle = marineBlue ? 'rgba(130, 210, 255, 0.34)' : 'rgba(150, 170, 192, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

function makeScratchCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function ensureCachedLayers(
  cache: RadarDrawCache,
  centerLat: number,
  centerLon: number,
  zoom: number,
  width: number,
  height: number,
  dpr: number,
  marineBlue: boolean,
  tileTick: number,
): void {
  const pw = Math.max(1, Math.round(width * dpr));
  const ph = Math.max(1, Math.round(height * dpr));
  const key = `${centerLat.toFixed(4)}:${centerLon.toFixed(4)}:${zoom}:${pw}:${ph}:${marineBlue ? 1 : 0}:${tileTick}`;
  if (cache.key === key && cache.baseCanvas) return;
  cache.key = key;

  if (!cache.baseCanvas) cache.baseCanvas = makeScratchCanvas(pw, ph);
  if (!cache.labelCanvas) cache.labelCanvas = makeScratchCanvas(pw, ph);
  if (!cache.baseCanvas || !cache.labelCanvas) return;

  if (cache.baseCanvas.width !== pw) cache.baseCanvas.width = pw;
  if (cache.baseCanvas.height !== ph) cache.baseCanvas.height = ph;
  if (cache.labelCanvas.width !== pw) cache.labelCanvas.width = pw;
  if (cache.labelCanvas.height !== ph) cache.labelCanvas.height = ph;

  const bctx = cache.baseCanvas.getContext('2d');
  const lctx = cache.labelCanvas.getContext('2d');
  if (!bctx || !lctx) return;

  bctx.save();
  bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = 'high';
  const seed = Math.abs(Math.sin(centerLat * 12.9 + centerLon * 7.3));
  drawProceduralTerrain(bctx, width, height, seed, Math.max(0.75, (zoom - 5) * 0.35), marineBlue);

  const tiles = visibleMapTiles(centerLat, centerLon, zoom, width, height);
  let drawn = 0;
  for (const tile of tiles) {
    const loaded = requestMapTile(tile.z, tile.x, tile.y);
    if (!loaded) continue;
    bctx.save();
    if (loaded.needsDarkFilter && 'filter' in bctx) {
      bctx.filter =
        'invert(0.92) hue-rotate(196deg) saturate(0.45) brightness(0.84) contrast(1.06)';
    }
    bctx.drawImage(loaded.image, tile.drawX, tile.drawY, tile.size, tile.size);
    bctx.restore();
    drawn++;
  }
  if (drawn > 0) {
    if (marineBlue) {
      bctx.globalCompositeOperation = 'screen';
      bctx.fillStyle = 'rgba(14, 82, 152, 0.66)';
      bctx.fillRect(0, 0, width, height);
      bctx.globalCompositeOperation = 'source-over';
      bctx.fillStyle = 'rgba(8, 70, 142, 0.24)';
      bctx.fillRect(0, 0, width, height);
    } else {
      bctx.fillStyle = 'rgba(14, 24, 38, 0.14)';
      bctx.fillRect(0, 0, width, height);
    }
  }
  bctx.restore();
  cache.tilesDrawn = drawn;

  lctx.save();
  lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  lctx.clearRect(0, 0, width, height);
  lctx.imageSmoothingEnabled = true;
  lctx.imageSmoothingQuality = 'high';
  if (drawn > 0) {
    lctx.globalAlpha = 0.92;
    for (const tile of tiles) {
      const label = requestMapLabelTile(tile.z, tile.x, tile.y);
      if (label) lctx.drawImage(label.image, tile.drawX, tile.drawY, tile.size, tile.size);
    }
  }
  lctx.restore();
}

function gridUvAtCanvas(
  px: number,
  py: number,
  snapshot: WeatherSnapshot,
  zoom: number,
  width: number,
  height: number,
): readonly [number, number] {
  const { latitude: cLat, longitude: cLon } = snapshot.location;
  const { spanLatDeg, spanLonDeg } = snapshot.spatial;
  const geo = canvasPxToLatLon(px, py, cLat, cLon, zoom, width, height);
  return [
    (geo.lon - (cLon - spanLonDeg)) / Math.max(0.01, spanLonDeg * 2),
    (cLat + spanLatDeg - geo.lat) / Math.max(0.01, spanLatDeg * 2),
  ];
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
): void {
  const ow = 96;
  const oh = 64;
  if (!cache.overlayCanvas) cache.overlayCanvas = makeScratchCanvas(ow, oh);
  const octx = cache.overlayCanvas?.getContext('2d');
  if (!cache.overlayCanvas || !octx) return;
  if (!cache.overlayImg || cache.overlayImg.width !== ow || cache.overlayImg.height !== oh) {
    cache.overlayImg = octx.createImageData(ow, oh);
  }
  const data = cache.overlayImg.data;
  const grid = snapshot.spatial;
  const windRad = ((snapshot.current.windDirection + 90) * Math.PI) / 180;
  const advScale = Math.min(0.12, (snapshot.current.windSpeed / 160) * 0.08);
  const advShift = (t - 0.5) * advScale;
  const advU = Math.cos(windRad) * advShift;
  const advV = Math.sin(windRad) * advShift;
  const tempShift = layer === 'temperature' ? hourlyTempDelta(snapshot, hourOffset) : 0;

  // Separable Web Mercator projection: longitude depends only on x, latitude only on y.
  const uByX = new Float32Array(ow);
  const vByY = new Float32Array(oh);
  for (let px = 0; px < ow; px++) {
    const cx = ((px + 0.5) / ow) * width;
    uByX[px] = gridUvAtCanvas(cx, 0, snapshot, zoom, width, height)[0];
  }
  for (let py = 0; py < oh; py++) {
    const cy = ((py + 0.5) / oh) * height;
    vByY[py] = gridUvAtCanvas(0, cy, snapshot, zoom, width, height)[1];
  }

  let ptr = 0;
  for (let py = 0; py < oh; py++) {
    const v0 = vByY[py]!;
    const vClamped = Math.max(0, Math.min(1, layer === 'radar' ? v0 - advV : v0));
    for (let px = 0; px < ow; px++) {
      const u0 = uByX[px]!;
      let rgba: readonly [number, number, number, number];
      if (layer === 'radar') {
        const uA = Math.max(0, Math.min(1, u0 - advU));
        const p0 = sampleBilinear(
          grid,
          uA,
          vClamped,
          (cell) => cell.futurePrecip[s0] ?? cell.precipitation,
        );
        const p1 = sampleBilinear(
          grid,
          uA,
          vClamped,
          (cell) => cell.futurePrecip[s1] ?? cell.precipitation,
        );
        rgba = radarRgba(p0 * (1 - t) + p1 * t);
      } else {
        const gu = Math.max(0, Math.min(1, u0));
        const temp = sampleBilinear(grid, gu, vClamped, (cell) => cell.temperature) + tempShift;
        rgba = thermalRgba(temp);
      }
      data[ptr++] = rgba[0];
      data[ptr++] = rgba[1];
      data[ptr++] = rgba[2];
      data[ptr++] = rgba[3];
    }
  }
  octx.putImageData(cache.overlayImg, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cache.overlayCanvas, 0, 0, width, height);
  ctx.restore();
}

/** Paints one crisp Retina frame of the real dark-theme basemap + smoothly animated weather layer. */
export function drawWeatherMapFrame(
  ctx: CanvasRenderingContext2D,
  options: {
    readonly width: number;
    readonly height: number;
    readonly dpr: number;
    readonly snapshot: WeatherSnapshot;
    readonly layer: MapLayerKind;
    readonly zoom: number;
    readonly progress: number;
    readonly dt: number;
    readonly tileTick: number;
    readonly reducedMotion: boolean;
    readonly particles: StreamParticle[];
    readonly cache: RadarDrawCache;
  },
): boolean {
  const {
    width: w,
    height: h,
    dpr,
    snapshot,
    layer,
    zoom,
    progress,
    dt,
    tileTick,
    reducedMotion,
    particles,
    cache,
  } = options;
  const { latitude: cLat, longitude: cLon } = snapshot.location;
  const marineBlue = layer === 'wind';
  const { s0, s1, t, hourOffset } = resolveTimelineBlend(progress);

  ensureCachedLayers(cache, cLat, cLon, zoom, w, h, dpr, marineBlue, tileTick);

  if (cache.baseCanvas) {
    ctx.drawImage(cache.baseCanvas, 0, 0, w, h);
  } else {
    const seed = Math.abs(Math.sin(cLat * 12.9 + cLon * 7.3));
    drawProceduralTerrain(ctx, w, h, seed, Math.max(0.75, (zoom - 5) * 0.35), marineBlue);
  }

  if (layer === 'radar' || layer === 'temperature') {
    paintSmoothFieldOverlay(ctx, cache, snapshot, layer, zoom, w, h, s0, s1, t, hourOffset);
  } else {
    const grid = snapshot.spatial;
    ctx.lineCap = 'round';
    for (const p of particles) {
      const x0 = p.u * w;
      const y0 = p.v * h;
      const [u0, v0] = gridUvAtCanvas(x0, y0, snapshot, zoom, w, h);
      const gu = Math.max(0, Math.min(1, u0));
      const gv = Math.max(0, Math.min(1, v0));
      const d0 = sampleBilinear(
        grid,
        gu,
        gv,
        (cell) => cell.futureWindDir[s0] ?? cell.windDirection,
      );
      const d1 = sampleBilinear(
        grid,
        gu,
        gv,
        (cell) => cell.futureWindDir[s1] ?? cell.windDirection,
      );
      const sp0 = sampleBilinear(
        grid,
        gu,
        gv,
        (cell) => cell.futureWindSpeed[s0] ?? cell.windSpeed,
      );
      const sp1 = sampleBilinear(
        grid,
        gu,
        gv,
        (cell) => cell.futureWindSpeed[s1] ?? cell.windSpeed,
      );
      const dir = lerpAngleDeg(d0, d1, t);
      const spd = sp0 * (1 - t) + sp1 * t;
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
        if (p.age >= p.maxAge || p.u < -0.05 || p.u > 1.05 || p.v < -0.05 || p.v > 1.05) {
          p.u = Math.random();
          p.v = Math.random();
          p.age = 0;
        }
      }
    }
  }

  if (cache.labelCanvas && cache.tilesDrawn > 0) {
    ctx.drawImage(cache.labelCanvas, 0, 0, w, h);
  }
  return cache.tilesDrawn > 0;
}
