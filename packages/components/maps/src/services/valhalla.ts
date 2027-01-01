/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { LngLat } from '../style/overlay.js';
import { isRecord, listOf, numberOf, textOf, type Ask } from './ask.js';
import type { MapRoute, RouteMode, RouteStep, TurnKind } from './osrm.js';

const VALHALLA = 'https://valhalla1.openstreetmap.de/route';
const VALHALLA_MAX_STRAIGHT_M = 1_150_000;
const BORDER_PENALTY_SEC = 86_400;

const COSTING: Readonly<Record<RouteMode, string>> = {
  drive: 'auto',
  walk: 'pedestrian',
  cycle: 'bicycle',
};

/** Ordered Trans-Canada domestic corridor anchors (west -> east) so long Canada-to-Canada routes stay visa-free. */
const CANADA_CORRIDOR: readonly LngLat[] = [
  [-121.4419, 49.3858], // Hope, BC
  [-120.3273, 50.6745], // Kamloops, BC
  [-114.0719, 51.0447], // Calgary, AB
  [-104.6189, 50.4452], // Regina, SK
  [-97.1384, 49.8951], // Winnipeg, MB
  [-94.4894, 49.767], // Kenora, ON
  [-89.2477, 48.3809], // Thunder Bay, ON
  [-84.7704, 47.994], // Wawa, ON
  [-84.3358, 46.5219], // Sault Ste. Marie, ON
  [-80.993, 46.4917], // Sudbury, ON
  [-79.4608, 46.3091], // North Bay, ON
  [-75.6972, 45.4215], // Ottawa, ON
  [-73.5673, 45.5017], // Montreal, QC
  [-71.208, 46.8139], // Quebec City, QC
  [-68.3251, 47.3765], // Edmundston, NB
  [-66.6431, 45.9636], // Fredericton, NB
  [-64.7782, 46.0878], // Moncton, NB
  [-63.5752, 44.6488], // Halifax, NS
];

export function haversineMetres([lon1, lat1]: LngLat, [lon2, lat2]: LngLat): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Rough polygon check covering populated Canadian regions (including Southern Ontario & Vancouver Island). */
export function isCanadaPoint([lon, lat]: LngLat): boolean {
  if (lon < -141 || lon > -52 || lat < 41.6 || lat > 83) return false;
  // West of Lake Superior: north of 49°N (except Vancouver Island down to 48.3°N).
  if (lon < -89.5) return lat >= (lon <= -122.7 && lon >= -128.5 ? 48.25 : 49.0);
  // Great Lakes & Southern Ontario peninsula (Windsor/Toronto/Niagara/Ottawa).
  if (lon < -74.5) return lat >= (lon >= -83.1 && lon <= -78.8 ? 41.7 : 44.0);
  // Quebec & Atlantic Canada.
  return lat >= 43.3;
}

/** Inserts domestic Trans-Canada waypoints when routing long-distance Canada -> Canada (> 1,150 km). */
export function canadaDomesticStops(stops: readonly LngLat[]): readonly LngLat[] {
  if (stops.length !== 2) return stops;
  const [from, to] = [stops[0]!, stops[1]!];
  if (!isCanadaPoint(from) || !isCanadaPoint(to)) return stops;
  if (haversineMetres(from, to) <= VALHALLA_MAX_STRAIGHT_M) return stops;
  const westToEast = from[0] < to[0];
  const minLon = Math.min(from[0], to[0]) + 1.8;
  const maxLon = Math.max(from[0], to[0]) - 1.8;
  const between = CANADA_CORRIDOR.filter(([lon]) => lon > minLon && lon < maxLon);
  const ordered = westToEast ? between : [...between].reverse();
  // Pick spaced corridor checkpoints (~600-800 km apart) so OSRM stays strictly on Canadian highways.
  const chosen: LngLat[] = [];
  let prev = from;
  for (const anchor of ordered) {
    if (haversineMetres(prev, anchor) >= 520_000 && haversineMetres(anchor, to) >= 320_000) {
      chosen.push(anchor);
      prev = anchor;
    }
  }
  return chosen.length > 0 ? [from, ...chosen, to] : stops;
}

/** Decodes Valhalla precision-6 encoded polyline into `[lon, lat]` coordinates. */
export function decodePolyline6(encoded: string): LngLat[] {
  const points: LngLat[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push([lng * 1e-6, lat * 1e-6]);
  }
  return points;
}

function valhallaTurn(code: number): TurnKind {
  switch (code) {
    case 1:
    case 2:
    case 3:
      return 'depart';
    case 4:
    case 5:
    case 6:
      return 'arrive';
    case 9:
      return 'slight-right';
    case 10:
      return 'right';
    case 11:
      return 'sharp-right';
    case 12:
    case 13:
      return 'uturn';
    case 14:
      return 'sharp-left';
    case 15:
      return 'left';
    case 16:
      return 'slight-left';
    case 18:
    case 20:
    case 23:
      return 'ramp-right';
    case 19:
    case 21:
    case 24:
      return 'ramp-left';
    case 25:
      return 'merge';
    case 26:
    case 27:
      return 'roundabout';
    default:
      return 'straight';
  }
}

function parseTrip(
  trip: unknown,
  mode: RouteMode,
  id: string,
): MapRoute | undefined {
  if (!isRecord(trip) || !isRecord(trip.summary)) return undefined;
  const legs = listOf(trip.legs);
  const points: LngLat[] = [];
  const steps: RouteStep[] = [];
  const streetLengths = new Map<string, number>();

  for (const leg of legs) {
    if (!isRecord(leg)) continue;
    const shape = textOf(leg.shape);
    if (!shape) continue;
    const legPts = decodePolyline6(shape);
    if (legPts.length === 0) continue;
    const startIdx = points.length;
    for (let i = startIdx > 0 ? 1 : 0; i < legPts.length; i += 1) {
      points.push(legPts[i]!);
    }
    for (const raw of listOf(leg.maneuvers)) {
      if (!isRecord(raw)) continue;
      const idx = numberOf(raw.begin_shape_index);
      const at = legPts[Math.min(legPts.length - 1, Math.max(0, idx))] ?? legPts[0]!;
      const names = listOf(raw.street_names).flatMap((n) => (typeof n === 'string' ? [n] : []));
      const street = names[0] ?? '';
      const metres = numberOf(raw.length) * 1000;
      const seconds = numberOf(raw.time);
      const exit = numberOf(raw.roundabout_exit_count);
      if (street) streetLengths.set(street, (streetLengths.get(street) ?? 0) + metres);
      steps.push({
        turn: valhallaTurn(numberOf(raw.type)),
        street,
        metres,
        seconds,
        at,
        ...(exit > 0 ? { exit } : {}),
      });
    }
  }
  if (points.length < 2) return undefined;
  const by = [...streetLengths].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  return {
    id,
    mode,
    metres: numberOf(trip.summary.length) * 1000,
    seconds: numberOf(trip.summary.time),
    points,
    steps,
    by,
  };
}

/**
 * Queries the public FOSSGIS Valhalla router with border-crossing avoidance when requested.
 * Returns `null` if the route exceeds Valhalla's single-request distance cap or is unreachable,
 * allowing callers to fall back seamlessly to OSRM / domestic corridor routing.
 */
export async function valhallaRoutes(
  stops: readonly LngLat[],
  mode: RouteMode,
  avoidBorders: boolean,
  ask: Ask = {},
): Promise<readonly MapRoute[] | null> {
  if (stops.length < 2) return [];
  let totalStraight = 0;
  for (let i = 1; i < stops.length; i += 1) {
    totalStraight += haversineMetres(stops[i - 1]!, stops[i]!);
  }
  if (totalStraight > VALHALLA_MAX_STRAIGHT_M) return null;

  const costing = COSTING[mode];
  const body = {
    locations: stops.map(([lon, lat]) => ({ lat, lon })),
    costing,
    units: 'kilometers',
    ...(stops.length === 2 ? { alternates: 1 } : {}),
    ...(avoidBorders
      ? {
          costing_options: {
            [costing]: {
              country_crossing_penalty: BORDER_PENALTY_SEC,
              country_crossing_cost: BORDER_PENALTY_SEC,
            },
          },
        }
      : {}),
  };

  try {
    const fetchFn = ask.fetch ?? fetch;
    const reply = await fetchFn(VALHALLA, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
      ...(ask.signal ? { signal: ask.signal } : {}),
    });
    if (!reply.ok) return null;
    const data: unknown = await reply.json();
    if (!isRecord(data)) return null;
    const out: MapRoute[] = [];
    const primary = parseTrip(data.trip, mode, `${mode}-0`);
    if (primary) out.push(primary);
    for (const [idx, alt] of listOf(data.alternates).entries()) {
      if (!isRecord(alt)) continue;
      const parsed = parseTrip(alt.trip, mode, `${mode}-${idx + 1}`);
      if (parsed) out.push(parsed);
    }
    return out.length > 0 ? out : null;
  } catch (error) {
    if (ask.signal?.aborted) throw error;
    return null;
  }
}
