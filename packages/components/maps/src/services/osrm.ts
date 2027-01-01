/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Ways between places from the public servers of OSRM: no key. */
import type { LngLat } from '../style/overlay.js';
import { askJson, isRecord, listOf, MapServiceError, numberOf, textOf, type Ask } from './ask.js';
import { canadaDomesticStops, valhallaRoutes } from './valhalla.js';

export interface RouteAsk extends Ask {
  /** Strongly avoids international border crossings when a domestic route exists (default: true). */
  readonly avoidBorders?: boolean;
}

export type RouteMode = 'drive' | 'walk' | 'cycle';
export type TurnKind =
  | 'depart'
  | 'arrive'
  | 'straight'
  | 'slight-left'
  | 'left'
  | 'sharp-left'
  | 'slight-right'
  | 'right'
  | 'sharp-right'
  | 'uturn'
  | 'merge'
  | 'ramp-left'
  | 'ramp-right'
  | 'roundabout';

export interface RouteStep {
  readonly turn: TurnKind;
  /** The street that it goes on by. */
  readonly street: string;
  readonly metres: number;
  readonly seconds: number;
  readonly at: LngLat;
  /** Which way out of a roundabout. */
  readonly exit?: number;
}
export interface MapRoute {
  readonly id: string;
  readonly mode: RouteMode;
  readonly metres: number;
  readonly seconds: number;
  readonly points: readonly LngLat[];
  readonly steps: readonly RouteStep[];
  /** The streets that it goes along for the most part. */
  readonly by: string;
}

/** The one of the project itself knows only cars; the others run at the German OpenStreetMap. */
const SERVERS: Readonly<Record<RouteMode, string>> = {
  drive: 'https://router.project-osrm.org/route/v1/driving',
  walk: 'https://routing.openstreetmap.de/routed-foot/route/v1/foot',
  cycle: 'https://routing.openstreetmap.de/routed-bike/route/v1/bike',
};

const pointOf = (value: unknown): LngLat | undefined => {
  const [x, y] = listOf(value);
  return typeof x === 'number' && typeof y === 'number' ? [x, y] : undefined;
};

const MODIFIERS: Readonly<Record<string, TurnKind>> = {
  left: 'left',
  right: 'right',
  'slight left': 'slight-left',
  'slight right': 'slight-right',
  'sharp left': 'sharp-left',
  'sharp right': 'sharp-right',
  uturn: 'uturn',
  straight: 'straight',
};

function turnOf(type: string | undefined, modifier: string | undefined): TurnKind {
  if (type === 'depart' || type === 'arrive' || type === 'merge') return type;
  if (type?.includes('roundabout') || type === 'rotary') return 'roundabout';
  if (type === 'on ramp' || type === 'off ramp' || type === 'fork')
    return modifier?.includes('left') ? 'ramp-left' : 'ramp-right';
  return MODIFIERS[modifier ?? ''] ?? 'straight';
}

function stepOf(value: unknown): RouteStep | undefined {
  if (!isRecord(value) || !isRecord(value.maneuver)) return undefined;
  const { maneuver } = value;
  const at = pointOf(maneuver.location);
  if (!at) return undefined;
  const exit = numberOf(maneuver.exit);
  return {
    turn: turnOf(textOf(maneuver.type), textOf(maneuver.modifier)),
    street: textOf(value.name) ?? textOf(value.ref) ?? '',
    metres: numberOf(value.distance),
    seconds: numberOf(value.duration),
    at,
    ...(exit > 0 ? { exit } : {}),
  };
}

/** Steps on one street that only tell its name anew are one step. */
function together(steps: readonly RouteStep[]): readonly RouteStep[] {
  const all: RouteStep[] = [];
  for (const step of steps) {
    const last = all.at(-1);
    if (last && step.turn === 'straight' && step.street === last.street)
      all[all.length - 1] = {
        ...last,
        metres: last.metres + step.metres,
        seconds: last.seconds + step.seconds,
      };
    else all.push(step);
  }
  return all;
}

function mainStreet(steps: readonly RouteStep[]): string {
  const lengths = new Map<string, number>();
  for (const { street, metres } of steps)
    if (street !== '') lengths.set(street, (lengths.get(street) ?? 0) + metres);
  return [...lengths].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

export async function findRoutes(
  stops: readonly LngLat[],
  mode: RouteMode,
  ask: RouteAsk = {},
): Promise<readonly MapRoute[]> {
  if (stops.length < 2) return [];
  const avoidBorders = ask.avoidBorders !== false;
  if (avoidBorders) {
    const domestic = await valhallaRoutes(stops, mode, true, ask);
    if (domestic && domestic.length > 0) return domestic;
  }
  const effectiveStops = avoidBorders ? canadaDomesticStops(stops) : stops;
  const path = effectiveStops.map(([x, y]) => `${x.toFixed(6)},${y.toFixed(6)}`).join(';');
  const query = new URLSearchParams({
    overview: 'full',
    geometries: 'geojson',
    steps: 'true',
    // Others are only known between two places.
    alternatives: effectiveStops.length === 2 ? '2' : 'false',
  });
  let answer: unknown;
  try {
    answer = await askJson(`${SERVERS[mode]}/${path}?${query}`, ask);
  } catch (error) {
    // It says so with an error when no road leads there.
    if (error instanceof MapServiceError && error.status === 400) return [];
    throw error;
  }
  const routes = isRecord(answer) ? listOf(answer.routes) : [];
  return routes.flatMap((route, index): MapRoute[] => {
    if (!isRecord(route) || !isRecord(route.geometry)) return [];
    const points = listOf(route.geometry.coordinates).flatMap((one) => {
      const point = pointOf(one);
      return point ? [point] : [];
    });
    const steps = together(
      listOf(route.legs).flatMap((leg) =>
        isRecord(leg) ? listOf(leg.steps).flatMap((step) => stepOf(step) ?? []) : [],
      ),
    );
    return [
      {
        id: `${mode}-${index}`,
        mode,
        metres: numberOf(route.distance),
        seconds: numberOf(route.duration),
        points,
        steps,
        by: mainStreet(steps),
      },
    ];
  });
}
