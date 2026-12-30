/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, type SemanticColorToken, type UiTheme } from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import type { Box } from '../maps/labels.js';
import type { MapPalette } from '../maps/palette.js';
import type { projector } from '../maps/view.js';
import { drawPinGlyph } from './map-glyphs.js';
import type { GeoCoord, LocatorEntity, RoutePreview } from './types.js';

export interface PlacedPin {
  readonly entity: LocatorEntity;
  /** Where the thing itself is. */
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly selected: boolean;
  /** How many more lie under this one. */
  readonly under: number;
}
export interface PinInk {
  readonly ctx: CanvasRenderingContext2D;
  readonly theme: UiTheme;
  readonly palette: MapPalette;
  /** Points of the canvas in a metre. */
  readonly metre: number;
}

const POINTER = 11;
const RING = 3.5;
/** How far the middle of the picture stands above the place. */
const rise = (pin: Pick<PlacedPin, 'radius'>): number => pin.radius + POINTER + 4;

const ink = (theme: UiTheme, name: SemanticColorToken, alpha?: number): string =>
  resolveColorToCss(colorToken(name, alpha), theme);

/** Chooses what stands on the map: of things in one spot the selected or the first is shown. */
export function placePins(
  entities: readonly LocatorEntity[],
  selectedId: string | null,
  project: ReturnType<typeof projector>,
  size: { readonly width: number; readonly height: number },
): readonly PlacedPin[] {
  const placed: PlacedPin[] = [];
  const order = [...entities].sort(
    (a, b) => Number(b.id === selectedId) - Number(a.id === selectedId),
  );
  for (const entity of order) {
    if (!entity.coord) continue;
    const { x, y } = project(entity.coord.lat, entity.coord.lon);
    if (x < -60 || x > size.width + 60 || y < -20 || y > size.height + 110) continue;
    const same = placed.findIndex((one) => Math.hypot(one.x - x, one.y - y) < 22);
    const over = placed[same];
    if (over) {
      placed[same] = { ...over, under: over.under + 1 };
      continue;
    }
    const selected = entity.id === selectedId;
    placed.push({ entity, x, y, selected, radius: selected ? 31 : 21, under: 0 });
  }
  // The near ones stand before the far ones, the selected before all.
  return placed.sort((a, b) => Number(a.selected) - Number(b.selected) || a.y - b.y);
}

export const pinAt = (pins: readonly PlacedPin[], x: number, y: number): PlacedPin | undefined =>
  pins.findLast(
    (pin) =>
      Math.hypot(pin.x - x, pin.y - rise(pin) - y) <= pin.radius + 4 ||
      Math.hypot(pin.x - x, pin.y - y) <= 9,
  );

/** What names of the map keep away from. */
export const pinSpots = (pins: readonly PlacedPin[]): readonly Box[] =>
  pins.map((pin) => ({
    x: pin.x - pin.radius - 4,
    y: pin.y - rise(pin) - pin.radius - 4,
    width: pin.radius * 2 + 8,
    height: rise(pin) + pin.radius + (pin.selected ? 32 : 12),
  }));

function dot(job: PinInk, x: number, y: number, radius: number): void {
  const { ctx, theme } = job;
  ctx.save();
  ctx.shadowColor = ink(theme, 'shadow');
  ctx.shadowBlur = 5;
  ctx.fillStyle = ink(theme, 'accentForeground');
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = ink(theme, 'info');
  ctx.beginPath();
  ctx.arc(x, y, radius - 2.2, 0, Math.PI * 2);
  ctx.fill();
}

/** Where this computer is, with how sure that is. */
export function drawMe(job: PinInk, at: { x: number; y: number }, coord: GeoCoord): void {
  const { ctx, theme } = job;
  reach(job, at.x, at.y, coord.accuracyM ?? 0);
  ctx.fillStyle = ink(theme, 'info', 0.16);
  ctx.beginPath();
  ctx.arc(at.x, at.y, 17, 0, Math.PI * 2);
  ctx.fill();
  dot(job, at.x, at.y, 9);
}

function reach(job: PinInk, x: number, y: number, metres: number): void {
  const radius = metres * job.metre;
  if (radius < 20) return;
  const { ctx, theme } = job;
  ctx.fillStyle = ink(theme, 'info', 0.12);
  ctx.strokeStyle = ink(theme, 'info', 0.4);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/** `beat` runs from 0 to 1 while a sound plays there. */
export function drawPin(job: PinInk, pin: PlacedPin, beat: number | undefined): void {
  const { ctx, theme, palette } = job;
  const { entity, x, y, radius, selected } = pin;
  const middle = y - rise(pin);
  if (selected) reach(job, x, y, entity.coord?.accuracyM ?? 0);
  if (beat !== undefined) {
    ctx.strokeStyle = ink(theme, 'accent', 1 - beat);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, middle, radius + RING + beat * 26, 0, Math.PI * 2);
    ctx.stroke();
  }
  dot(job, x, y, 6.5);
  // The frame and its pointer are one shape, so the shadow has no seam.
  const outer = radius + RING;
  const half = 0.24;
  ctx.save();
  ctx.shadowColor = ink(theme, 'shadow');
  ctx.shadowBlur = selected ? 14 : 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = palette.frame;
  ctx.beginPath();
  ctx.arc(x, middle, outer, Math.PI / 2 + half, Math.PI / 2 - half + Math.PI * 2);
  ctx.quadraticCurveTo(x + 3, middle + outer + 1, x, middle + outer + POINTER - RING);
  ctx.quadraticCurveTo(
    x - 3,
    middle + outer + 1,
    x - Math.sin(half) * outer,
    middle + Math.cos(half) * outer,
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const person = entity.kind === 'person';
  const face = ctx.createLinearGradient(x, middle - radius, x, middle + radius);
  const tone = person ? entity.avatarTone : 'textSecondary';
  face.addColorStop(0, ink(theme, tone, person ? 0.72 : 0.1));
  face.addColorStop(1, ink(theme, tone, person ? 1 : 0.26));
  ctx.fillStyle = ink(theme, 'surfaceElevated');
  ctx.beginPath();
  ctx.arc(x, middle, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(x, middle, radius, 0, Math.PI * 2);
  ctx.fill();
  const scale = (radius / 21) * 1.35;
  if (entity.kind === 'item' && entity.badgeEmoji) {
    ctx.font = `${Math.round(radius * 1.05)}px Inter, system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ink(theme, 'textPrimary');
    ctx.fillText(entity.badgeEmoji, x, middle + 1);
  } else {
    const color = ink(theme, person ? 'accentForeground' : 'textPrimary');
    drawPinGlyph(ctx, entity, x, middle, scale, color);
  }

  if (pin.under > 0) {
    const [bx, by] = [x + radius * 0.78, middle - radius * 0.78];
    ctx.fillStyle = ink(theme, 'info');
    ctx.beginPath();
    ctx.arc(bx, by, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ink(theme, 'accentForeground');
    ctx.font = '700 10px Inter, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(pin.under + 1), bx, by + 0.5);
  }
  if (!selected) return;
  ctx.font = '600 12px Inter, system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = palette.halo;
  ctx.strokeText(entity.name, x, y + 11);
  ctx.fillStyle = palette.ink;
  ctx.fillText(entity.name, x, y + 11);
}

/** The way there as a bow through the air: it is no road, and does not look like one. */
export function drawWay(
  job: PinInk,
  route: RoutePreview,
  project: ReturnType<typeof projector>,
): void {
  const { ctx, theme } = job;
  const from = project(route.from.lat, route.from.lon);
  const to = project(route.to.lat, route.to.lon);
  const bow = Math.min(72, Math.hypot(to.x - from.x, to.y - from.y) * 0.18);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.quadraticCurveTo((from.x + to.x) / 2, (from.y + to.y) / 2 - bow, to.x, to.y);
  ctx.strokeStyle = ink(theme, 'accentForeground', 0.7);
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = ink(theme, 'info');
  ctx.lineWidth = 4;
  ctx.setLineDash([1, 9]);
  ctx.stroke();
  ctx.restore();
}
