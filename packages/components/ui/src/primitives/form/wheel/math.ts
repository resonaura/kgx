/* SPDX-License-Identifier: Apache-2.0. */
import type { IconSource } from '../../icons/types.js';

export interface PickerStyleOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly icon?: IconSource;
  readonly disabled?: boolean;
}

export const WHEEL_DRUM_HEIGHT_PX = 200;
export const WHEEL_ROW_HEIGHT_PX = 34;
export const WHEEL_LENS_HEIGHT_PX = 36;
export const WHEEL_DRAG_STEP_PX = 34;
export const WHEEL_SCROLL_STEP_PX = 34;
export const WHEEL_SETTLE_STIFFNESS = 220;
export const WHEEL_SETTLE_DAMPING = 26;
export const WHEEL_TRACK_STIFFNESS = 420;
export const WHEEL_TRACK_DAMPING = 40;

const DRUM_RADIUS_PX = 94;
const PERSPECTIVE_DEPTH_PX = 230;
const ANGLE_STEP_RAD = 0.4;
const MAX_VISIBLE_THETA = 1.48;

export function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function rubberBandClamp(pos: number, maxIndex: number): number {
  if (pos < 0) return pos * 0.26;
  if (pos > maxIndex) return maxIndex + (pos - maxIndex) * 0.26;
  return pos;
}

/** Shortest unwrapped target slot to reach `targetIdx` from `currentSlot` on a circular drum. */
export function shortestLoopSlot(currentSlot: number, targetIdx: number, length: number): number {
  const curMod = mod(currentSlot, length);
  let diff = targetIdx - curMod;
  if (diff > length / 2) diff -= length;
  if (diff < -length / 2) diff += length;
  return currentSlot + diff;
}

export function resolveOptionIndex<T extends string>(
  options: readonly PickerStyleOption<T>[],
  slot: number,
  loop: boolean,
): number {
  if (options.length === 0) return 0;
  const rounded = Math.round(slot);
  const start = loop
    ? mod(rounded, options.length)
    : Math.max(0, Math.min(options.length - 1, rounded));
  if (!options[start]?.disabled) return start;
  for (let dist = 1; dist < options.length; dist++) {
    const up = loop ? mod(start + dist, options.length) : start + dist;
    if (up < options.length && !options[up]?.disabled) return up;
    const down = loop ? mod(start - dist, options.length) : start - dist;
    if (down >= 0 && !options[down]?.disabled) return down;
  }
  return start;
}

export function findTappedSlot<T extends string>(
  options: readonly PickerStyleOption<T>[],
  drumPos: number,
  localY: number,
  loop: boolean,
): number | null {
  if (options.length === 0) return null;
  let bestSlot: number | null = null;
  let bestDist = WHEEL_ROW_HEIGHT_PX * 0.9;
  const drumMidY = WHEEL_DRUM_HEIGHT_PX / 2;
  const minSlot = loop ? Math.floor(drumPos) - 4 : Math.max(0, Math.floor(drumPos) - 4);
  const maxSlot = loop
    ? Math.ceil(drumPos) + 4
    : Math.min(options.length - 1, Math.ceil(drumPos) + 4);
  for (let slot = minSlot; slot <= maxSlot; slot++) {
    const idx = loop ? mod(slot, options.length) : slot;
    if (options[idx]?.disabled) continue;
    const theta = (slot - drumPos) * ANGLE_STEP_RAD;
    if (Math.abs(theta) > MAX_VISIBLE_THETA) continue;
    const centerY = drumMidY + DRUM_RADIUS_PX * Math.sin(theta);
    const dist = Math.abs(localY - centerY);
    if (dist <= bestDist) {
      bestDist = dist;
      bestSlot = slot;
    }
  }
  return bestSlot;
}

export function visibleDrumSlots(
  drumPos: number,
  length: number,
  loop: boolean,
): readonly number[] {
  if (length === 0) return [];
  const minSlot = loop ? Math.floor(drumPos) - 4 : Math.max(0, Math.floor(drumPos) - 4);
  const maxSlot = loop ? Math.ceil(drumPos) + 4 : Math.min(length - 1, Math.ceil(drumPos) + 4);
  const slots: number[] = [];
  for (let slot = minSlot; slot <= maxSlot; slot++) slots.push(slot);
  return slots;
}

export interface WheelFacetGeometry {
  readonly translateY: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly opacity: number;
  readonly isCenter: boolean;
}

/** Computes smooth 3D cylindrical projection and edge-faded opacity for a facet at `delta` slots from center. */
export function computeWheelFacet(delta: number): WheelFacetGeometry | null {
  const theta = delta * ANGLE_STEP_RAD;
  if (Math.abs(theta) > MAX_VISIBLE_THETA) return null;
  const cosTheta = Math.max(0.06, Math.cos(theta));
  const translateY = Number((DRUM_RADIUS_PX * Math.sin(theta)).toFixed(2));
  const persp = PERSPECTIVE_DEPTH_PX / (PERSPECTIVE_DEPTH_PX + DRUM_RADIUS_PX * (1 - cosTheta));
  const scaleX = Number(persp.toFixed(3));
  const scaleY = Number(Math.max(0.22, cosTheta).toFixed(3));
  const edgeRatio = Math.min(1, Math.abs(theta) / MAX_VISIBLE_THETA);
  const edgeFade = Math.max(0, 1 - Math.pow(edgeRatio, 2.1));
  const opacity = Number((Math.pow(cosTheta, 1.25) * edgeFade).toFixed(3));
  return { translateY, scaleX, scaleY, opacity, isCenter: Math.abs(delta) < 0.45 };
}

/** Finds the first enabled option matching a keyboard typeahead buffer. */
export function matchWheelTypeahead<T extends string>(
  options: readonly PickerStyleOption<T>[],
  buffer: string,
): number {
  const query = buffer.toLowerCase();
  const exact = options.findIndex(
    (o) => !o.disabled && (o.label.toLowerCase() === query || o.value.toLowerCase() === query),
  );
  if (exact >= 0) return exact;
  return options.findIndex(
    (o) =>
      !o.disabled &&
      (o.label.toLowerCase().startsWith(query) || o.value.toLowerCase().startsWith(query)),
  );
}

/** Normalizes DOM and native pixel/line/page wheel deltas to pixels. */
export function normalizeWheelDeltaPx(deltaY: number, deltaMode: number): number {
  const mult = deltaMode === 1 ? (Math.abs(deltaY) <= 12 ? 24 : 1) : deltaMode === 2 ? 160 : 1;
  return deltaY * mult;
}

/** Detects a discrete mouse-wheel detent click vs continuous trackpad scroll. */
export function isDiscreteWheelClick(dy: number, deltaMode: number, wheelActive: boolean): boolean {
  if (wheelActive) return false;
  if (deltaMode !== 0) return true;
  const abs = Math.abs(dy);
  return abs >= 96 && (abs % 100 === 0 || abs % 120 === 0);
}

/** Finds the next enabled slot offset by `delta` from `baseSlot`. */
export function nextEnabledSlot<T extends string>(
  options: readonly PickerStyleOption<T>[],
  baseSlot: number,
  delta: number,
  loop: boolean,
): number | null {
  for (let step = 0; step < options.length; step++) {
    const cand = baseSlot + delta + (delta >= 0 ? step : -step);
    if (!loop && (cand < 0 || cand >= options.length)) return null;
    const idx = loop ? mod(cand, options.length) : cand;
    if (options[idx] && !options[idx]!.disabled) return cand;
  }
  return null;
}

/** Projects a drag release velocity into a smooth flick target slot. */
export function projectFlickTarget(
  pos: number,
  velocity: number,
  length: number,
  loop: boolean,
): number {
  const offset = Math.abs(velocity) > 1.0 ? Math.max(-18, Math.min(18, velocity * 0.18)) : 0;
  const raw = pos + offset;
  return loop ? raw : Math.max(0, Math.min(length - 1, raw));
}
