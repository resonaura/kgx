/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MarkupItem, MarkupPoint } from '../pdf/types.js';

type Stroke = Extract<MarkupItem, { kind: 'pen' | 'highlighter' }>;

const far = (a: MarkupPoint, b: MarkupPoint): number => Math.hypot(a.x - b.x, a.y - b.y);

/** How far a point lies from a straight line between two others. */
function fromLine(point: MarkupPoint, a: MarkupPoint, b: MarkupPoint): number {
  const long = far(a, b) || 1e-9;
  return Math.abs((b.x - a.x) * (a.y - point.y) - (a.x - point.x) * (b.y - a.y)) / long;
}

const mean = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);

/** The place where the pen turned back for the head of an arrow, if it did. */
function tipOf(points: readonly MarkupPoint[]): number | null {
  const start = points[0];
  if (!start) return null;
  const distances = points.map((point) => far(start, point));
  const longest = Math.max(...distances);
  const tip = distances.indexOf(longest);
  const back = points.slice(tip);
  const way = back.reduce((sum, point, at) => sum + far(point, back[at - 1] ?? point), 0);
  return tip > points.length * 0.4 && way > longest * 0.12 && way < longest * 1.4 ? tip : null;
}

/**
 * Makes a clean shape of one that was drawn by hand: a line, an arrow, an oval or a rectangle.
 * What is none of them stays as it was drawn. `aspect` is the width of the picture by its height.
 */
export function shapeOf(stroke: Stroke, aspect: number): MarkupItem {
  // All lengths in heights of the picture, or a round thing would not count as round.
  const points = stroke.points.map(({ x, y }) => ({ x: x * aspect, y }));
  const [first, last] = [points[0], points.at(-1)];
  if (!first || !last || points.length < 6) return stroke;
  const way = points.reduce((sum, point, at) => sum + far(point, points[at - 1] ?? point), 0);
  if (way < 0.02) return stroke;
  const { id, color, strokeWidth, opacity } = stroke;
  const base = { id, color, strokeWidth, opacity };
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  const [wide, high] = [right - left, bottom - top];
  const size = Math.max(wide, high);
  const line = (kind: 'line' | 'arrow', to: MarkupPoint): MarkupItem => ({
    ...base,
    kind,
    x1: first.x / aspect,
    y1: first.y,
    x2: to.x / aspect,
    y2: to.y,
  });

  if (far(first, last) < way * 0.18 && Math.min(wide, high) > size * 0.12) {
    const [cx, cy] = [left + wide / 2, top + high / 2];
    const oval = mean(
      points.map(({ x, y }) =>
        Math.abs(Math.hypot((x - cx) / (wide / 2), (y - cy) / (high / 2)) - 1),
      ),
    );
    const box = mean(
      points.map(
        ({ x, y }) =>
          Math.min(x - left, right - x, y - top, bottom - y) / (Math.min(wide, high) / 2),
      ),
    );
    if (Math.min(oval, box) > 0.2) return stroke;
    const kind = oval < box ? 'ellipse' : 'rect';
    return { ...base, kind, x: left / aspect, y: top, width: wide / aspect, height: high };
  }
  const isStraight = (until: number): boolean => {
    const end = points[until];
    if (!end) return false;
    const off = Math.max(...points.slice(0, until + 1).map((point) => fromLine(point, first, end)));
    return off < far(first, end) * 0.07;
  };
  if (isStraight(points.length - 1) && way < far(first, last) * 1.15) return line('line', last);
  const tip = tipOf(points);
  const end = tip === null ? undefined : points[tip];
  if (tip !== null && end && isStraight(tip)) return line('arrow', end);
  return stroke;
}
