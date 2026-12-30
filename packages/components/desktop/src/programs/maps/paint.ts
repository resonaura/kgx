/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { TileFeature, VectorTile } from './mvt.js';
import type { MapPalette } from './palette.js';

export interface PaintJob {
  readonly ctx: CanvasRenderingContext2D;
  readonly tile: VectorTile;
  readonly palette: MapPalette;
  /** How far the map is zoomed, counted as for tiles 256 points wide. */
  readonly zoom: number;
  /** Side of the whole vector tile in points; one painted square may show a part of it. */
  readonly side: number;
  /** Set when the houses stand up: how many points a metre is high. */
  readonly metre?: number;
}

const field = (one: TileFeature, name: string): string => String(one.fields[name] ?? '');

interface RoadKind {
  readonly width: number;
  readonly from: number;
  readonly highway?: boolean;
}
/** Width at zoom 14, in points, from the narrowest to the widest. */
const ROADS: readonly (readonly [string, RoadKind])[] = [
  ['service', { width: 1, from: 14 }],
  ['minor', { width: 1.9, from: 12 }],
  ['busway', { width: 1.9, from: 13 }],
  ['tertiary', { width: 2.8, from: 11 }],
  ['secondary', { width: 3.4, from: 10 }],
  ['primary', { width: 4, from: 8 }],
  ['trunk', { width: 4.6, from: 6, highway: true }],
  ['motorway', { width: 5, from: 5, highway: true }],
];
const roadWidth = (kind: RoadKind, zoom: number): number =>
  Math.max(0.5, kind.width * 1.48 ** (zoom - 14));

function trace(job: PaintJob, one: TileFeature, extent: number, lift = 0): void {
  const { ctx } = job;
  const scale = job.side / extent;
  for (const part of one.parts) {
    ctx.moveTo((part[0] ?? 0) * scale, (part[1] ?? 0) * scale - lift);
    for (let at = 2; at + 1 < part.length; at += 2)
      ctx.lineTo((part[at] ?? 0) * scale, (part[at + 1] ?? 0) * scale - lift);
    if (one.kind === 'area') ctx.closePath();
  }
}

function fill(
  job: PaintJob,
  layer: string,
  color: string,
  wanted: (one: TileFeature) => boolean,
): void {
  const found = job.tile.get(layer);
  if (!found) return;
  job.ctx.beginPath();
  for (const one of found.features)
    if (one.kind === 'area' && wanted(one)) trace(job, one, found.extent);
  job.ctx.fillStyle = color;
  job.ctx.fill();
}

function stroke(
  job: PaintJob,
  layer: string,
  look: { readonly color: string; readonly width: number; readonly dash?: readonly number[] },
  wanted: (one: TileFeature) => boolean,
): void {
  const found = job.tile.get(layer);
  if (!found) return;
  const { ctx } = job;
  ctx.beginPath();
  for (const one of found.features)
    if (one.kind === 'line' && wanted(one)) trace(job, one, found.extent);
  ctx.strokeStyle = look.color;
  ctx.lineWidth = look.width;
  ctx.setLineDash([...(look.dash ?? [])]);
  ctx.stroke();
}

const among =
  (...classes: readonly string[]) =>
  (one: TileFeature): boolean =>
    classes.includes(field(one, 'class'));

function paintRoads(job: PaintJob): void {
  const { zoom, palette } = job;
  const above = (one: TileFeature): boolean => field(one, 'brunnel') !== 'tunnel';
  if (zoom >= 15)
    stroke(
      job,
      'transportation',
      { color: palette.path, width: 1, dash: [3, 2.5] },
      (one) => above(one) && among('path')(one),
    );
  stroke(
    job,
    'transportation',
    { color: palette.rail, width: zoom >= 14 ? 1.4 : 0.8 },
    (one) => above(one) && among('rail')(one) && zoom >= 11,
  );
  const shown = ROADS.filter(([, kind]) => zoom >= kind.from);
  if (zoom >= 13)
    for (const [name, kind] of shown)
      stroke(
        job,
        'transportation',
        { color: palette.casing, width: roadWidth(kind, zoom) + 1.5 },
        (one) => above(one) && among(name)(one),
      );
  for (const [name, kind] of shown)
    stroke(
      job,
      'transportation',
      { color: kind.highway ? palette.highway : palette.road, width: roadWidth(kind, zoom) },
      (one) => above(one) && among(name)(one),
    );
}

/** Walls first and roofs over them, from the far houses to the near ones. */
function raiseHouses(job: PaintJob, metre: number): void {
  const found = job.tile.get('building');
  if (!found) return;
  const { ctx, palette } = job;
  const scale = job.side / found.extent;
  const nearest = (one: TileFeature): number => {
    let most = -Infinity;
    for (const part of one.parts)
      for (let at = 1; at < part.length; at += 2) most = Math.max(most, part[at] ?? 0);
    return most;
  };
  const houses = found.features
    .filter((one) => one.kind === 'area' && one.fields.hide_3d !== true)
    .map((one) => ({ one, near: nearest(one) }))
    .sort((a, b) => a.near - b.near);
  for (const { one } of houses) {
    const height = Number(one.fields.render_height ?? 5);
    const lift = Math.min(90, (Number.isFinite(height) ? height : 5) * metre);
    ctx.beginPath();
    for (const part of one.parts)
      for (let at = 0; at + 1 < part.length; at += 2) {
        const next = (at + 2) % part.length;
        const x = (part[at] ?? 0) * scale;
        const y = (part[at + 1] ?? 0) * scale;
        const toX = (part[next] ?? 0) * scale;
        const toY = (part[next + 1] ?? 0) * scale;
        // Only the walls that look at us; the rest stand behind the roof.
        if (toX >= x) continue;
        ctx.moveTo(x, y);
        ctx.lineTo(toX, toY);
        ctx.lineTo(toX, toY - lift);
        ctx.lineTo(x, y - lift);
        ctx.closePath();
      }
    ctx.fillStyle = palette.wall;
    ctx.fill();
    ctx.beginPath();
    trace(job, one, found.extent, lift);
    ctx.fillStyle = palette.building;
    ctx.fill();
    ctx.strokeStyle = palette.wall;
    ctx.lineWidth = 0.5;
    ctx.setLineDash([]);
    ctx.stroke();
  }
}

/** Paints one vector tile: ground, water, houses, roads. Names go over the top, see `labels.ts`. */
export function paintTile(job: PaintJob): void {
  const { ctx, palette, zoom } = job;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  fill(job, 'landuse', palette.town, among('residential', 'suburb'));
  fill(job, 'landcover', palette.wood, among('wood', 'wetland'));
  fill(job, 'landcover', palette.sand, among('sand', 'rock'));
  fill(job, 'park', palette.wood, () => zoom < 12);
  if (zoom >= 12) {
    fill(job, 'landuse', palette.works, among('industrial', 'railway', 'quarry', 'military'));
    fill(job, 'landuse', palette.shops, among('retail', 'commercial'));
    fill(job, 'landuse', palette.school, among('school', 'university', 'college', 'library'));
    fill(job, 'landuse', palette.care, among('hospital'));
  }
  fill(job, 'landcover', palette.park, among('grass'));
  fill(job, 'landuse', palette.park, among('pitch', 'playground', 'stadium', 'cemetery', 'zoo'));
  fill(job, 'water', palette.water, (one) => field(one, 'brunnel') !== 'tunnel');
  stroke(
    job,
    'waterway',
    { color: palette.water, width: Math.max(0.8, 1.3 ** (zoom - 11)) },
    (one) => field(one, 'brunnel') !== 'tunnel' && (zoom >= 13 || among('river')(one)),
  );
  fill(job, 'transportation', palette.road, among('pier', 'bridge'));
  fill(job, 'aeroway', palette.works, () => true);
  stroke(
    job,
    'aeroway',
    { color: palette.road, width: roadWidth({ width: 5, from: 10 }, zoom) },
    () => zoom >= 11,
  );
  if (job.metre === undefined && zoom >= 14) fill(job, 'building', palette.building, () => true);
  paintRoads(job);
  stroke(
    job,
    'boundary',
    { color: palette.border, width: 1, dash: [5, 3] },
    (one) => Number(one.fields.admin_level) <= 4 && one.fields.maritime !== 1,
  );
  if (job.metre !== undefined) raiseHouses(job, job.metre);
}
