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
