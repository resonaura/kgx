/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MarkupPoint } from '../types.js';

interface Picture {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array | Uint8ClampedArray;
}

/** How fast the light changes at a pixel. */
function edgeAt({ width, height, pixels }: Picture, x: number, y: number): number {
  const light = (column: number, row: number): number => {
    const cx = Math.max(0, Math.min(width - 1, column));
    const cy = Math.max(0, Math.min(height - 1, row));
    const at = (cy * width + cx) * 4;
    return 0.3 * (pixels[at] ?? 0) + 0.59 * (pixels[at + 1] ?? 0) + 0.11 * (pixels[at + 2] ?? 0);
  };
  return Math.hypot(light(x + 1, y) - light(x - 1, y), light(x, y + 1) - light(x, y - 1));
}

/** Points at even steps along a closed line. */
function evenly(points: readonly (readonly [number, number])[], step: number) {
  const out: (readonly [number, number])[] = [];
  points.forEach(([x1, y1], index) => {
    const [x2, y2] = points[(index + 1) % points.length] ?? [x1, y1];
    const count = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / step));
    for (let part = 0; part < count; part += 1)
      out.push([x1 + ((x2 - x1) * part) / count, y1 + ((y2 - y1) * part) / count]);
  });
  return out;
}

/**
 * Pulls a line that was drawn around a thing onto its edge. Every point looks for the strongest
 * edge across the line, and all of them together keep the line without jumps: the cheapest way is
 * found from the first point to the last.
 */
export function snapToEdges(
  drawn: readonly MarkupPoint[],
  picture: Picture,
  reach = Math.max(4, Math.round(Math.min(picture.width, picture.height) * 0.035)),
): readonly MarkupPoint[] {
  const { width, height } = picture;
  if (drawn.length < 3) return drawn;
  const line = evenly(
    drawn.map(({ x, y }) => [x * width, y * height] as const),
    Math.max(2, reach / 3),
  );
  const count = reach * 2 + 1;
  const across = line.map(([x, y], index) => {
    const [ax, ay] = line[(index + line.length - 1) % line.length] ?? [x, y];
    const [bx, by] = line[(index + 1) % line.length] ?? [x, y];
    const long = Math.hypot(bx - ax, by - ay) || 1;
    const [nx, ny] = [-(by - ay) / long, (bx - ax) / long];
    return Array.from({ length: count }, (_, shift) => {
      const px = x + nx * (shift - reach);
      const py = y + ny * (shift - reach);
      const cost = 90 / (6 + edgeAt(picture, Math.round(px), Math.round(py)));
      return { x: px, y: py, cost: cost + (Math.abs(shift - reach) / reach) * 0.6 };
    });
  });
  let costs = (across[0] ?? []).map(({ cost }) => cost);
  const ways: number[][] = [];
  for (const places of across.slice(1)) {
    const way: number[] = [];
    costs = places.map(({ cost }, shift) => {
      let best = shift;
      let least = Infinity;
      for (let from = Math.max(0, shift - 2); from <= Math.min(count - 1, shift + 2); from += 1) {
        const total = (costs[from] ?? 0) + Math.abs(from - shift) * 0.7;
        if (total < least) [least, best] = [total, from];
      }
      way.push(best);
      return least + cost;
    });
    ways.push(way);
  }
  let shift = costs.indexOf(Math.min(...costs));
  const out: MarkupPoint[] = [];
  for (let index = across.length - 1; index >= 0; index -= 1) {
    const place = across[index]?.[shift];
    if (place) out.push({ x: place.x / width, y: place.y / height });
    shift = ways[index - 1]?.[shift] ?? shift;
  }
  return out.toReversed();
}
