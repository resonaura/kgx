/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, type UiTheme } from '@kgx/ir';
import { resolveColorToCss, resolveColorToSrgb } from '@kgx/host';
import {
  latLonToWorldPx,
  requestLocatorBaseTile,
  requestLocatorLabelTile,
  visibleMapTiles,
} from './geo.js';
import { drawPinGlyph } from './map-glyphs.js';
import type { GeoCoord, LocatorEntity, MapStyle, RoutePreview } from './types.js';

export interface MapCamera {
  lat: number;
  lon: number;
  zoom: number;
}

export interface RenderedPin {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export interface MapDrawInput {
  readonly ctx: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  readonly camera: MapCamera;
  readonly style: MapStyle;
  readonly map3d: boolean;
  readonly theme: UiTheme;
  readonly me: GeoCoord;
  readonly entities: readonly LocatorEntity[];
  readonly selectedId: string | null;
  readonly route: RoutePreview | null;
  readonly pulsePhase: number;
}

type RgbLike = readonly [number, number, number, ...number[]];

function rgbaStr(rgb: RgbLike, alpha: number): string {
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${alpha})`;
}

function mixRgb(a: RgbLike, b: RgbLike, t: number): readonly [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Projects a WGS84 point into canvas coordinates (respecting 3D tilt foreshortening). */
export function projectCoord(
  coord: GeoCoord,
  camera: MapCamera,
  width: number,
  height: number,
  map3d: boolean,
): { readonly x: number; readonly y: number } {
  const center = latLonToWorldPx(camera.lat, camera.lon, camera.zoom);
  const pt = latLonToWorldPx(coord.lat, coord.lon, camera.zoom);
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  if (!map3d) {
    return { x: width / 2 + dx, y: height / 2 + dy };
  }
  const tiltY = dy * 0.78;
  const persp = 1 + (tiltY / Math.max(240, height)) * 0.22;
  return { x: width / 2 + dx * persp, y: height * 0.52 + tiltY };
}

function drawProceduralDarkBase(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: MapCamera,
  bgRgb: RgbLike,
  infoRgb: RgbLike,
  borderRgb: RgbLike,
): void {
  const slateBase = mixRgb(bgRgb, infoRgb, 0.14);
  const waterTone = mixRgb(bgRgb, infoRgb, 0.24);
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, rgbaStr(slateBase, 1));
  grad.addColorStop(1, rgbaStr(waterTone, 1));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const world = latLonToWorldPx(camera.lat, camera.lon, camera.zoom);
  const gridStep = 64;
  const ox = -(((world.x % gridStep) + gridStep) % gridStep);
  const oy = -(((world.y % gridStep) + gridStep) % gridStep);

  // Subtle topographic grid & arterial highway geometry so offline/initial frames look rich.
  ctx.strokeStyle = rgbaStr(borderRgb, 0.2);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = ox; x < width; x += gridStep) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = oy; y < height; y += gridStep) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  // Soft coastal / terrain bands derived from deterministic Mercator harmonics.
  ctx.strokeStyle = rgbaStr(infoRgb, 0.14);
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    const baseY = height * (0.22 + i * 0.21);
    for (let x = 0; x <= width; x += 28) {
      const wx = (world.x - width / 2 + x) * 0.0045;
      const wy = baseY + Math.sin(wx + i * 1.4) * 26 + Math.cos(wx * 0.5 - i) * 14;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }
}

/** Draws full-bleed dark vector/tile map, pulsing accuracy circle, route line, and interactive pins. */
export function drawLocatorMap(input: MapDrawInput): readonly RenderedPin[] {
  const {
    ctx,
    width,
    height,
    camera,
    style,
    map3d,
    theme,
    me,
    entities,
    selectedId,
    route,
    pulsePhase,
  } = input;

  const bgRgb = resolveColorToSrgb(colorToken('background'), theme);
  const surfaceRgb = resolveColorToSrgb(colorToken('surface'), theme);
  const borderRgb = resolveColorToSrgb(colorToken('border'), theme);
  const accentRgb = resolveColorToSrgb(colorToken('accent'), theme);
  const infoRgb = resolveColorToSrgb(colorToken('info'), theme);
  const successRgb = resolveColorToSrgb(colorToken('success'), theme);
  const warningRgb = resolveColorToSrgb(colorToken('warning'), theme);
  const criticalRgb = resolveColorToSrgb(colorToken('critical'), theme);
  const inkCss = resolveColorToCss(colorToken('textPrimary'), theme);
  const accentFgCss = resolveColorToCss(colorToken('accentForeground'), theme);

  drawProceduralDarkBase(ctx, width, height, camera, bgRgb, infoRgb, borderRgb);

  const intZoom = Math.max(2, Math.min(16, Math.round(camera.zoom)));
  const zoomScale = 2 ** (camera.zoom - intZoom);
  const tiles = visibleMapTiles(
    camera.lat,
    camera.lon,
    intZoom,
    Math.ceil(width / zoomScale) + 256,
    Math.ceil(height / zoomScale) + 256,
  );

  ctx.save();
  ctx.translate(width / 2, map3d ? height * 0.52 : height / 2);
  if (map3d) ctx.scale(1, 0.78);
  ctx.scale(zoomScale, zoomScale);
  ctx.translate(-width / 2, -height / 2);

  let anyTile = false;
  for (const tile of tiles) {
    const loaded = requestLocatorBaseTile(style, tile.z, tile.x, tile.y);
    if (!loaded) continue;
    anyTile = true;
    ctx.save();
    if (loaded.needsDarkFilter) {
      ctx.filter = 'invert(0.92) hue-rotate(188deg) saturate(0.72) brightness(0.84) contrast(1.06)';
    }
    ctx.drawImage(loaded.image, tile.drawX, tile.drawY, tile.size + 0.5, tile.size + 0.5);
    ctx.restore();
  }

  // Subtle dark-teal slate glaze over Explore tiles to unify map with Liquid Glass sidebar.
  if (anyTile && style === 'explore') {
    ctx.fillStyle = rgbaStr(mixRgb(bgRgb, infoRgb, 0.28), theme.mode === 'dark' ? 0.28 : 0.14);
    ctx.fillRect(-width, -height, width * 3, height * 3);
  }

  if (style !== 'satellite') {
    for (const tile of tiles) {
      const label = requestLocatorLabelTile(style, tile.z, tile.x, tile.y);
      if (label) {
        ctx.drawImage(label.image, tile.drawX, tile.drawY, tile.size + 0.5, tile.size + 0.5);
      }
    }
  }
  ctx.restore();

  // Subtle atmospheric horizon depth vignette in 3D mode.
  if (map3d) {
    const fog = ctx.createLinearGradient(0, 0, 0, height * 0.34);
    fog.addColorStop(0, rgbaStr(bgRgb, 0.72));
    fog.addColorStop(1, rgbaStr(bgRgb, 0));
    ctx.fillStyle = fog;
    ctx.fillRect(0, 0, width, height * 0.34);
  }

  // Active Directions curved route polyline.
  if (route) {
    const p0 = projectCoord(route.from, camera, width, height, map3d);
    const p1 = projectCoord(route.to, camera, width, height, map3d);
    const mx = (p0.x + p1.x) / 2;
    const my = (p0.y + p1.y) / 2 - Math.min(72, Math.hypot(p1.x - p0.x, p1.y - p0.y) * 0.18);
    ctx.save();
    ctx.strokeStyle = rgbaStr(accentRgb, 0.3);
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.quadraticCurveTo(mx, my, p1.x, p1.y);
    ctx.stroke();

    ctx.strokeStyle = rgbaStr(accentRgb, 0.96);
    ctx.lineWidth = 3.5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.quadraticCurveTo(mx, my, p1.x, p1.y);
    ctx.stroke();
    ctx.restore();
  }

  // Current user location pulsing beacon ("Me").
  const mePt = projectCoord(me, camera, width, height, map3d);
  ctx.save();
  ctx.fillStyle = rgbaStr(infoRgb, 0.18);
  ctx.beginPath();
  ctx.arc(mePt.x, mePt.y, 16 + pulsePhase * 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = accentFgCss;
  ctx.beginPath();
  ctx.arc(mePt.x, mePt.y, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgbaStr(infoRgb, 1);
  ctx.beginPath();
  ctx.arc(mePt.x, mePt.y, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const pins: RenderedPin[] = [];
  const ordered = [...entities].sort((a, b) =>
    a.id === selectedId ? 1 : b.id === selectedId ? -1 : 0,
  );

  // Deduplicate/cluster colocated pins (within 26px) so Home devices don't stack into unreadable blobs.
  interface PlacedPin {
    readonly entity: LocatorEntity;
    readonly x: number;
    readonly y: number;
    readonly selected: boolean;
    readonly clusterCount: number;
  }
  const placed: PlacedPin[] = [];
  // Iterate selected-first so the selected entity always becomes the cluster representative.
  const priority = [...ordered].reverse();
  for (const entity of priority) {
    if (!entity.coord) continue;
    const pt = projectCoord(entity.coord, camera, width, height, map3d);
    if (pt.x < -60 || pt.x > width + 60 || pt.y < -60 || pt.y > height + 60) continue;
    const existing = placed.findIndex((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 26);
    if (existing >= 0) {
      const prev = placed[existing];
      if (prev) placed[existing] = { ...prev, clusterCount: prev.clusterCount + 1 };
      continue;
    }
    placed.push({
      entity,
      x: pt.x,
      y: pt.y,
      selected: entity.id === selectedId,
      clusterCount: 1,
    });
  }

  // Track placed label rects so lower-priority labels never overlap higher-priority ones.
  const labelRects: { x: number; y: number; w: number; h: number }[] = [];
  const labelFits = (x: number, y: number, w: number, h: number): boolean => {
    for (const r of labelRects) {
      if (x < r.x + r.w + 4 && x + w + 4 > r.x && y < r.y + r.h + 3 && y + h + 3 > r.y) {
        return false;
      }
    }
    labelRects.push({ x, y, w, h });
    return true;
  };

  // Pre-reserve selected label rect first so it always renders cleanly on top.
  const showLabel = new Map<string, { text: string; pw: number }>();
  ctx.font = '600 10.5px system-ui, -apple-system, sans-serif';
  for (const p of placed) {
    const rawName = p.entity.name;
    const labelText = rawName.length > 20 ? `${rawName.slice(0, 19)}…` : rawName;
    const pw = Math.ceil(ctx.measureText(labelText).width) + 16;
    const r = p.selected ? 23 : 18;
    if (labelFits(p.x - pw / 2, p.y + r + 8, pw, 18)) {
      showLabel.set(p.entity.id, { text: labelText, pw });
    }
  }

  // Draw bottom-to-top so the selected pin paints last (on top).
  for (const item of [...placed].reverse()) {
    const { entity, x, y, selected, clusterCount } = item;
    const r = selected ? 23 : 18;
    pins.push({ id: entity.id, x, y, radius: r + 8 });

    // Pulsing radar accuracy circle around selected entity (or playing sound).
    const isPlaying = entity.kind !== 'person' && entity.sound === 'playing';
    if (selected || isPlaying) {
      const ringTone = isPlaying ? accentRgb : infoRgb;
      const baseRad = Math.max(38, Math.min(84, (entity.coord?.accuracyM ?? 30) * 1.4));
      ctx.save();
      ctx.fillStyle = rgbaStr(ringTone, 0.13);
      ctx.beginPath();
      ctx.arc(x, y, baseRad, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgbaStr(ringTone, (1 - pulsePhase) * 0.72);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r + pulsePhase * (baseRad - r + 14), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Ground drop shadow.
    ctx.save();
    ctx.fillStyle = rgbaStr(bgRgb, 0.55);
    ctx.beginPath();
    ctx.ellipse(x, y + r + 5, r * 0.55, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Circular pin disc.
    const fillRgb =
      entity.kind === 'person'
        ? entity.avatarTone === 'success'
          ? successRgb
          : entity.avatarTone === 'warning'
            ? warningRgb
            : entity.avatarTone === 'critical'
              ? criticalRgb
              : entity.avatarTone === 'info'
                ? infoRgb
                : accentRgb
        : selected
          ? accentRgb
          : mixRgb(surfaceRgb, bgRgb, 0.18);

    ctx.fillStyle = rgbaStr(fillRgb, 0.96);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // Outer glass rim + optional battery arc on devices.
    ctx.strokeStyle = selected ? accentFgCss : rgbaStr(borderRgb, 0.85);
    ctx.lineWidth = selected ? 2.5 : 1.6;
    ctx.stroke();

    if (entity.kind === 'device' && entity.battery) {
      const batTone = entity.battery.charging
        ? successRgb
        : entity.battery.level <= 20
          ? criticalRgb
          : infoRgb;
      const frac = Math.max(0.05, Math.min(1, entity.battery.level / 100));
      ctx.strokeStyle = rgbaStr(batTone, 0.92);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(x, y, r + 3.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();
    }

    // Glyph / Silhouette inside the pin.
    const pinInk = selected || entity.kind === 'person' ? accentFgCss : inkCss;
    drawPinGlyph(ctx, entity, x, y, selected ? 1.15 : 0.95, pinInk);

    // Subtle cluster count badge when multiple entities share a location.
    if (clusterCount > 1) {
      const bx = x + r * 0.78;
      const by = y - r * 0.78;
      ctx.fillStyle = rgbaStr(infoRgb, 0.96);
      ctx.beginPath();
      ctx.arc(bx, by, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgbaStr(bgRgb, 0.8);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = accentFgCss;
      ctx.font = '700 9px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`+${clusterCount - 1}`, bx, by + 0.5);
    }

    // Compact non-overlapping floating pill label underneath pin.
    const lbl = showLabel.get(entity.id);
    if (lbl) {
      ctx.font = '600 10.5px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const ph = 18;
      const pxLeft = x - lbl.pw / 2;
      const pyTop = y + r + 8;
      ctx.fillStyle = rgbaStr(surfaceRgb, selected ? 0.95 : 0.86);
      ctx.beginPath();
      ctx.roundRect(pxLeft, pyTop, lbl.pw, ph, 6);
      ctx.fill();
      ctx.strokeStyle = rgbaStr(borderRgb, 0.6);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = inkCss;
      ctx.fillText(lbl.text, x, pyTop + ph / 2 + 0.5);
    }
    ctx.restore();
  }

  return pins;
}
