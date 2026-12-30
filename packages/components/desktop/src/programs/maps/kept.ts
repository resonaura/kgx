/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  KIND_INK,
  type LngLat,
  type MapCamera,
  type MapDepth,
  type MapGround,
  type MapPlace,
  type PlaceKind,
} from '@kgx/maps';

/** What stays of the program between two starts. */
export interface KeptMaps {
  readonly ground?: MapGround | undefined;
  readonly depth?: MapDepth | undefined;
  readonly camera?: MapCamera | undefined;
  readonly saved?: readonly MapPlace[];
  readonly recent?: readonly MapPlace[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const isNumber = (value: unknown): value is number => Number.isFinite(value);
const isKind = (value: unknown): value is PlaceKind =>
  typeof value === 'string' && Object.hasOwn(KIND_INK, value);

function pointOf(value: unknown): LngLat | undefined {
  if (!Array.isArray(value)) return undefined;
  const [x, y]: unknown[] = value;
  return isNumber(x) && isNumber(y) && Math.abs(x) <= 540 && Math.abs(y) <= 90 ? [x, y] : undefined;
}

function placeOf(value: unknown): MapPlace[] {
  if (!isRecord(value)) return [];
  const at = pointOf(value.at);
  const { id, name, address, kind, word, lines } = value;
  if (!at || typeof id !== 'string' || typeof name !== 'string') return [];
  return [
    {
      id,
      name,
      at,
      address: typeof address === 'string' ? address : '',
      lines: Array.isArray(lines) ? lines.filter((one) => typeof one === 'string') : [],
      kind: isKind(kind) ? kind : 'place',
      ...(typeof word === 'string' ? { word } : {}),
    },
  ];
}

function cameraOf(value: unknown): MapCamera | undefined {
  if (!isRecord(value)) return undefined;
  const center = pointOf(value.center);
  const { zoom, bearing, pitch } = value;
  if (!center || !isNumber(zoom) || !isNumber(bearing) || !isNumber(pitch)) return undefined;
  return { center, zoom, bearing, pitch };
}

/** Reads a file that another version may have written, or a hand. */
export function readKept(text: string | null | undefined): KeptMaps {
  if (!text) return {};
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return {};
  }
  if (!isRecord(value)) return {};
  const { ground, depth, camera, saved, recent } = value;
  return {
    ground: ground === 'standard' || ground === 'satellite' ? ground : undefined,
    depth: depth === '2d' || depth === '3d' || depth === 'terrain' ? depth : undefined,
    camera: cameraOf(camera),
    saved: Array.isArray(saved) ? saved.flatMap(placeOf) : [],
    recent: Array.isArray(recent) ? recent.flatMap(placeOf) : [],
  };
}
