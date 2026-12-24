/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface FrameRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The side or corner of a window in the hand: letters of the compass. */
export type FrameEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export type SnapZone =
  'left' | 'right' | 'full' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface FrameLimits {
  readonly minWidth: number;
  readonly minHeight: number;
}

const within = (value: number, low: number, high: number): number =>
  Math.max(low, Math.min(Math.max(low, high), value));

/** Moves one or two sides; the opposite ones stay, also when the window is as small as it goes. */
export function resizeFrame(
  rect: FrameRect,
  edge: FrameEdge,
  dx: number,
  dy: number,
  { minWidth, minHeight }: FrameLimits,
  area?: FrameRect,
): FrameRect {
  let { x, y, width, height } = rect;
  if (edge.includes('e')) width = Math.max(minWidth, width + dx);
  if (edge.includes('s')) height = Math.max(minHeight, height + dy);
  if (edge.includes('w')) {
    width = Math.max(minWidth, rect.width - dx);
    x = rect.x + rect.width - width;
  }
  if (edge.includes('n')) {
    // The title stays below the menu bar.
    const top = area ? Math.max(area.y, rect.y + dy) : rect.y + dy;
    height = Math.max(minHeight, rect.y + rect.height - top);
    y = rect.y + rect.height - height;
  }
  return { x, y, width, height };
}

/** Moves a window so that enough of its title stays on the screen to take it by. */
export function moveFrame(rect: FrameRect, dx: number, dy: number, area: FrameRect): FrameRect {
  const keep = 80;
  return {
    ...rect,
    x: within(rect.x + dx, area.x + keep - rect.width, area.x + area.width - keep),
    y: within(rect.y + dy, area.y, area.y + area.height - 30),
  };
}

/** Where a window goes when it is let go of with the pointer at the side of the screen. */
export function snapZone(x: number, y: number, area: FrameRect): SnapZone | null {
  const reach = 6;
  const corner = area.height / 5;
  const left = x <= area.x + reach;
  const right = x >= area.x + area.width - 1 - reach;
  if (left || right) {
    const side = left ? 'left' : 'right';
    if (y < area.y + corner) return `top-${side}`;
    if (y > area.y + area.height - corner) return `bottom-${side}`;
    return side;
  }
  return y <= area.y + reach ? 'full' : null;
}

export function zoneFrame(zone: SnapZone, area: FrameRect): FrameRect {
  if (zone === 'full') return area;
  const half = Math.floor(area.width / 2);
  const right = zone.endsWith('right');
  const quarter = zone.includes('-');
  const high = Math.floor(area.height / 2);
  const low = zone.startsWith('bottom');
  return {
    x: area.x + (right ? half : 0),
    y: area.y + (low ? high : 0),
    width: right ? area.width - half : half,
    height: quarter ? (low ? area.height - high : high) : area.height,
  };
}

/** A window taken by its title out of its full size, so that the pointer stays on the title. */
export function unsnapFrame(
  from: FrameRect,
  to: { readonly width: number; readonly height: number },
  pointer: { readonly x: number; readonly y: number },
): FrameRect {
  const part = (pointer.x - from.x) / Math.max(1, from.width);
  return {
    x: Math.round(pointer.x - to.width * part),
    y: from.y,
    width: to.width,
    height: to.height,
  };
}
