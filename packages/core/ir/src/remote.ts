/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Where a remote's arrow goes. A TV's own focus engine answers this for native apps. Browsers and
 * the KGX engine have none, so this one does: pure, over the places of what can be focused.
 */

import type { AdaptiveBounds, AdaptiveEnvironment } from './adaptive.js';

export type RemoteDirection = 'up' | 'down' | 'left' | 'right';

export interface RemoteTarget<T> extends AdaptiveBounds {
  readonly id: T;
}

/** What is half a pixel aside is not aside: places come from a layout with parts of pixels. */
const SLACK = 1;
/** How much worse a step aside is than one straight ahead. */
const ASIDE = 2;

interface Edges {
  readonly start: number;
  readonly end: number;
}

const along = (box: AdaptiveBounds, vertical: boolean): Edges =>
  vertical ? { start: box.y, end: box.y + box.height } : { start: box.x, end: box.x + box.width };

/**
 * The target that an arrow leads to from a place, or nothing when there is none that way. What
 * lies straight ahead comes before what is nearer but aside, so a grid is walked by its rows and
 * columns and a short row still leads to the one below. Sideways there is only straight ahead: at
 * the end of a short row the focus stays, and does not climb to the longer one above.
 */
export function nextRemoteTarget<T>(
  from: AdaptiveBounds,
  direction: RemoteDirection,
  targets: readonly RemoteTarget<T>[],
): T | undefined {
  const vertical = direction === 'up' || direction === 'down';
  const forward = direction === 'down' || direction === 'right';
  const here = along(from, vertical);
  const across = along(from, !vertical);
  let best: { readonly id: T; readonly score: number } | undefined;
  for (const target of targets) {
    const there = along(target, vertical);
    const ahead = forward
      ? there.start >= here.start + SLACK && there.end > here.end + SLACK
      : there.end <= here.end - SLACK && there.start < here.start - SLACK;
    if (!ahead) continue;
    const beside = along(target, !vertical);
    const gap = Math.max(0, forward ? there.start - here.end : here.start - there.end);
    const aside = Math.max(0, beside.start - across.end, across.start - beside.end);
    const off = Math.abs(beside.start + beside.end - across.start - across.end) / 2;
    if (aside > 0 && !vertical) continue;
    // Straight ahead first, then the nearest, and of those as near the best aligned.
    const score = (aside > 0 ? 1e6 : 0) + gap * 100 + aside * 100 * ASIDE + off;
    if (!best || score < best.score) best = { id: target.id, score };
  }
  return best?.id;
}

/** The place nearest to one that is gone, for focus that must not get lost with it. */
export function nearestRemoteTarget<T>(
  from: AdaptiveBounds,
  targets: readonly RemoteTarget<T>[],
): T | undefined {
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  let best: { readonly id: T; readonly distance: number } | undefined;
  for (const target of targets) {
    const distance = Math.hypot(target.x + target.width / 2 - x, target.y + target.height / 2 - y);
    if (!best || distance < best.distance) best = { id: target.id, distance };
  }
  return best?.id;
}

/** The height of a TV screen in the units that its layouts are drawn in. */
const TV_LINES = 540;

/**
 * Logical pixels in one unit of a layout that is read across a room. Android calls a TV 540 points
 * high and tvOS 1080, and a browser window may be anything, but the wall is the same.
 */
export function viewingUnit(environment: AdaptiveEnvironment): number {
  const { width, height } = environment.window;
  return Math.max(0.5, Math.min(height / TV_LINES, width / ((TV_LINES * 16) / 9)));
}

/** What an old TV may cut off on each side, as both platforms ask to keep clear. */
export const TV_SAFE_PART = 0.05;
