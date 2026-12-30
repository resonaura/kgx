/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  drawPlaceSign,
  KIND_INK,
  type DrawPicture,
  type MapLine,
  type MapOverlay,
  type MapPin,
  type MapSpot,
  type PlaceKind,
} from '@kgx/maps';
import type { MapsState } from './session.js';

const isKind = (value: string | undefined): value is PlaceKind =>
  value !== undefined && Object.hasOwn(KIND_INK, value);

const SIZE = 58;
/** A large round sign with a foot that stands on the place. */
export const drawMapsPicture: DrawPicture = (name, make) => {
  const [what, kind] = name.split(':');
  if (what === 'here') {
    const board = make(30, 30);
    const { context } = board;
    context.shadowColor = 'rgba(8, 20, 48, 0.4)';
    context.shadowBlur = 5;
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(15, 15, 9, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
    const ink = context.createLinearGradient(0, 8, 0, 22);
    ink.addColorStop(0, '#4aa3ff');
    ink.addColorStop(1, '#1670f0');
    context.fillStyle = ink;
    context.beginPath();
    context.arc(15, 15, 6.4, 0, Math.PI * 2);
    context.fill();
    return board;
  }
  if (what === 'start') {
    const board = make(22, 22);
    const { context } = board;
    context.shadowColor = 'rgba(8, 20, 48, 0.4)';
    context.shadowBlur = 3;
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(11, 11, 7, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
    context.fillStyle = '#3a4252';
    context.beginPath();
    context.arc(11, 11, 3.4, 0, Math.PI * 2);
    context.fill();
    return board;
  }
  if (what !== 'pin' || !isKind(kind)) return undefined;
  const board = make(SIZE, SIZE + 4);
  const { context } = board;
  const [x, y, radius] = [SIZE / 2, 27, 21];
  context.shadowColor = 'rgba(8, 14, 28, 0.38)';
  context.shadowBlur = 7;
  context.shadowOffsetY = 2;
  context.fillStyle = KIND_INK[kind].to;
  context.beginPath();
  context.moveTo(x - 8, y + 18);
  context.quadraticCurveTo(x - 2.4, y + 24, x, y + 30);
  context.quadraticCurveTo(x + 2.4, y + 24, x + 8, y + 18);
  context.closePath();
  context.fill();
  drawPlaceSign(context, kind, x, y, radius / 9);
  return board;
};

/** What the map shows of what a person looks at. */
export function overlayOf(
  state: Pick<MapsState, 'here' | 'place' | 'directions' | 'saved'>,
): MapOverlay {
  const { here, place, directions, saved } = state;
  const pins: MapPin[] = [];
  const lines: MapLine[] = [];
  const spots: MapSpot[] = [];
  if (here) {
    spots.push({ id: 'here', at: here.at, radius: here.accuracy });
    pins.push({ id: 'here', at: here.at, picture: 'here', anchor: 'center', rank: 1 });
  }
  if (directions) {
    for (const route of directions.routes)
      lines.push({
        id: route.id,
        points: route.points,
        chosen: route.id === directions.chosen,
        dotted: route.mode === 'walk',
      });
    const way = directions.routes.find(({ id }) => id === directions.chosen);
    const start = way?.points[0];
    if (start && directions.from !== 'here')
      pins.push({ id: 'start', at: start, picture: 'start', anchor: 'center', rank: 2 });
    const { to } = directions;
    if (to && to !== 'here')
      pins.push({ id: to.id, at: to.at, picture: `pin:${to.kind}`, label: to.name, rank: 9 });
  } else {
    for (const one of saved)
      if (one.id !== place?.id)
        pins.push({ id: one.id, at: one.at, picture: `pin:${one.kind}`, rank: 3 });
    if (place)
      pins.push({
        id: place.id,
        at: place.at,
        picture: `pin:${place.kind}`,
        label: place.name,
        rank: 9,
      });
  }
  return { pins, lines, spots };
}
