/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, type SemanticColorToken, type UiTheme } from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import type { DrawPicture, MapOverlay, MapPin } from '@kgx/maps';
import { latLonToWorldPx } from '../../weather/tiles.js';
import { drawPinGlyph } from './glyphs.js';
import type { LocatorEntity, LocatorState } from '../types.js';

type Ink = CanvasRenderingContext2D;

/** What stands in one spot of the map. */
export interface PinGroup {
  readonly entity: LocatorEntity;
  readonly selected: boolean;
  /** How many more lie under this one. */
  readonly under: number;
}

const POINTER = 11;
const RING = 3.5;
const RADIUS = { selected: 31, other: 21 } as const;
/** Things that are nearer than this on the screen share a pin. */
const TOGETHER = 30;

const ink = (theme: UiTheme, name: SemanticColorToken, alpha?: number): string =>
  resolveColorToCss(colorToken(name, alpha), theme);

/** Of things in one spot the selected or the first is shown. */
export function groupPins(
  entities: readonly LocatorEntity[],
  selectedId: string | null,
  zoom: number,
): readonly PinGroup[] {
  const groups: {
    entity: LocatorEntity;
    selected: boolean;
    under: number;
    x: number;
    y: number;
  }[] = [];
  const order = [...entities].sort(
    (a, b) => Number(b.id === selectedId) - Number(a.id === selectedId),
  );
  for (const entity of order) {
    if (!entity.coord) continue;
    const { x, y } = latLonToWorldPx(entity.coord.lat, entity.coord.lon, zoom);
    const over = groups.find((one) => Math.hypot(one.x - x, one.y - y) < TOGETHER);
    if (over) over.under += 1;
    else groups.push({ entity, selected: entity.id === selectedId, under: 0, x, y });
  }
  return groups;
}

const pictureOf = ({ entity, selected, under }: PinGroup): string =>
  ['who', selected ? 'large' : 'small', under, entity.id].join(':');

/** The things, the way there and this computer, as the map shows them. */
export function overlayOf(
  { me, meKnown, route }: Pick<LocatorState, 'me' | 'meKnown' | 'route'>,
  groups: readonly PinGroup[],
): MapOverlay {
  const here = [me.coord.lon, me.coord.lat] as const;
  const pins: MapPin[] = meKnown
    ? [{ id: 'me', at: here, picture: 'me', anchor: 'center', rank: 1 }]
    : [];
  const spots = meKnown ? [{ id: 'me', at: here, radius: me.coord.accuracyM ?? 0 }] : [];
  groups.forEach((group, index) => {
    const { entity, selected } = group;
    if (!entity.coord) return;
    const at = [entity.coord.lon, entity.coord.lat] as const;
    if (selected) spots.push({ id: entity.id, at, radius: entity.coord.accuracyM ?? 0 });
    pins.push({
      id: entity.id,
      at,
      picture: pictureOf(group),
      ...(selected ? { label: entity.name } : {}),
      rank: selected ? 1000 : 500 - index,
    });
  });
  const lines = route
    ? [{ id: 'way', chosen: true, points: route.points ?? [], dotted: false }]
    : [];
  return { pins, lines, spots };
}

function dot(ctx: Ink, theme: UiTheme, x: number, y: number, radius: number): void {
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

const ROOM = 14;

/** Draws the pictures by the names that `overlayOf` gives them. */
export const pinPictures =
  (
    now: () => { readonly theme: UiTheme; readonly entities: readonly LocatorEntity[] },
  ): DrawPicture =>
  (name, make) => {
    const { theme, entities } = now();
    const [what, size, under, ...id] = name.split(':');
    if (what === 'me') {
      const board = make(40, 40);
      board.context.fillStyle = ink(theme, 'info', 0.16);
      board.context.beginPath();
      board.context.arc(20, 20, 17, 0, Math.PI * 2);
      board.context.fill();
      dot(board.context, theme, 20, 20, 9);
      return board;
    }
    const entity = entities.find((one) => one.id === id.join(':'));
    if (what !== 'who' || !entity) return undefined;
    const radius = size === 'large' ? RADIUS.selected : RADIUS.other;
    const outer = radius + RING;
    const board = make((outer + ROOM) * 2, outer * 2 + ROOM + POINTER);
    drawPin(board.context, theme, entity, radius, Number(under), outer + ROOM, outer + ROOM);
    return board;
  };

function drawPin(
  ctx: Ink,
  theme: UiTheme,
  entity: LocatorEntity,
  radius: number,
  under: number,
  x: number,
  middle: number,
): void {
  // The frame and its pointer are one shape, so the shadow has no seam.
  const outer = radius + RING;
  const half = 0.24;
  ctx.save();
  ctx.shadowColor = ink(theme, 'shadow');
  ctx.shadowBlur = radius > RADIUS.other ? 12 : 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = ink(theme, theme.mode === 'dark' ? 'textSecondary' : 'surfaceElevated');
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

  if (under > 0) {
    const [bx, by] = [x + radius * 0.78, middle - radius * 0.78];
    ctx.fillStyle = ink(theme, 'info');
    ctx.beginPath();
    ctx.arc(bx, by, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ink(theme, 'accentForeground');
    ctx.font = '700 10px Inter, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(under + 1), bx, by + 0.5);
  }
}
