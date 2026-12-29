/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Path data for the shapes that icons are made of, on a canvas of 1024. */

const n = (value: number): string => String(Math.round(value * 100) / 100);
const at = (x: number, y: number): string => `${n(x)} ${n(y)}`;

export const circlePath = (x: number, y: number, r: number): string =>
  `M${at(x - r, y)}a${n(r)} ${n(r)} 0 1 1 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 1 ${n(-2 * r)} 0Z`;

export function rectPath(x: number, y: number, width: number, height: number, r: number): string {
  const arc = (dx: number, dy: number): string => `a${n(r)} ${n(r)} 0 0 1 ${at(dx, dy)}`;
  return (
    `M${at(x + r, y)}h${n(width - 2 * r)}${arc(r, r)}v${n(height - 2 * r)}${arc(-r, r)}` +
    `h${n(2 * r - width)}${arc(-r, -r)}v${n(2 * r - height)}${arc(r, -r)}Z`
  );
}

/** A line with round ends. */
export function linePath(
  from: readonly [number, number],
  to: readonly [number, number],
  width: number,
): string {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const r = width / 2;
  const scale = r / Math.hypot(dx, dy);
  const [nx, ny] = [-dy * scale, dx * scale];
  const cap = (x: number, y: number): string => `A${n(r)} ${n(r)} 0 0 1 ${at(x, y)}`;
  return (
    `M${at(from[0] - nx, from[1] - ny)}L${at(to[0] - nx, to[1] - ny)}${cap(to[0] + nx, to[1] + ny)}` +
    `L${at(from[0] + nx, from[1] + ny)}${cap(from[0] - nx, from[1] - ny)}Z`
  );
}

/** A polygon with corners as round as its sides allow, up to `r`. */
export function polygonPath(points: readonly (readonly [number, number])[], r: number): string {
  const steps = points.map((point, index) => {
    const towards = (other: readonly [number, number]): readonly [number, number] => {
      const [dx, dy] = [other[0] - point[0], other[1] - point[1]];
      const length = Math.hypot(dx, dy);
      const part = Math.min(r, length / 2) / length;
      return [point[0] + dx * part, point[1] + dy * part];
    };
    const before = towards(points.at(index - 1) ?? point);
    const after = towards(points[(index + 1) % points.length] ?? point);
    return `${index === 0 ? 'M' : 'L'}${at(...before)}Q${at(...point)} ${at(...after)}`;
  });
  return `${steps.join('')}Z`;
}

/** The point at an angle in degrees, clockwise from the top. */
export function around(
  [x, y]: readonly [number, number],
  r: number,
  degrees: number,
): readonly [number, number] {
  const angle = (degrees * Math.PI) / 180;
  return [x + r * Math.sin(angle), y - r * Math.cos(angle)];
}

/** A line through points, with round ends and corners. */
export const wirePath = (points: readonly (readonly [number, number])[], width: number): string =>
  points
    .slice(1)
    .map((to, index) => linePath(points[index] ?? to, to, width))
    .join('');

/** A ring. */
export const ringPath = (x: number, y: number, r: number, width: number): string => {
  const inner = r - width;
  return (
    circlePath(x, y, r) +
    `M${at(x - inner, y)}a${n(inner)} ${n(inner)} 0 1 0 ${n(2 * inner)} 0` +
    `a${n(inner)} ${n(inner)} 0 1 0 ${n(-2 * inner)} 0Z`
  );
};

/** A rectangle with round corners, turned around its middle. */
export function turnedRectPath(
  [x, y]: readonly [number, number],
  width: number,
  height: number,
  r: number,
  degrees: number,
): string {
  const angle = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const to = (dx: number, dy: number): string =>
    at(x + dx * cos - dy * sin, y + dx * sin + dy * cos);
  const [w, h] = [width / 2, height / 2];
  const arc = (dx: number, dy: number): string => `A${n(r)} ${n(r)} 0 0 1 ${to(dx, dy)}`;
  return (
    `M${to(r - w, -h)}L${to(w - r, -h)}${arc(w, r - h)}L${to(w, h - r)}${arc(w - r, h)}` +
    `L${to(r - w, h)}${arc(-w, h - r)}L${to(-w, r - h)}${arc(r - w, -h)}Z`
  );
}

type Point = readonly [number, number];

/** One side of a curve, seen the way that it runs: round where the curve turns away from it. */
function edgeOf(points: readonly Point[], r: number): string {
  const directions = points.slice(1).map((to, index) => {
    const [x, y] = points[index] ?? to;
    return Math.atan2(to[1] - y, to[0] - x);
  });
  return points
    .map(([x, y], index) => {
      const before = directions[Math.max(0, index - 1)] ?? 0;
      const after = directions[Math.min(directions.length - 1, index)] ?? before;
      const off = (angle: number): string => at(x + r * Math.sin(angle), y - r * Math.cos(angle));
      const turn = Math.atan2(Math.sin(after - before), Math.cos(after - before));
      if (Math.abs(turn) < 0.12) return off((before + before + turn) / 2);
      return turn > 0
        ? `${off(before)}A${n(r)} ${n(r)} 0 0 1 ${off(after)}`
        : `${off(before)}L${off(after)}`;
    })
    .join('L');
}

/** The outline of a curve given by many points, thick on both sides, with round ends. */
export function tracePath(points: readonly Point[], width: number): string {
  const r = width / 2;
  const cap = `A${n(r)} ${n(r)} 0 0 1 `;
  const there = edgeOf(points, r);
  const start = /^\S+ [^LA]+/.exec(there)?.[0] ?? '';
  return `M${there}${cap}${edgeOf(points.toReversed(), r)}${cap}${start}Z`;
}
