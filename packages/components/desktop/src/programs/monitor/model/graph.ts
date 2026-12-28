/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface Frame {
  readonly width: number;
  readonly height: number;
  /** How many moments fit; the newest one is at the right side. */
  readonly slots: number;
}

const round = (value: number): number => Math.round(value * 100) / 100;

interface Point {
  readonly x: number;
  readonly y: number;
}

function pointsOf(values: readonly number[], max: number, frame: Frame): readonly Point[] {
  const { width, height, slots } = frame;
  const shown = values.slice(-slots);
  const step = width / Math.max(1, slots - 1);
  return shown.map((value, index) => ({
    x: round(width - (shown.length - 1 - index) * step),
    y: round(height - Math.min(1, Math.max(0, value / Math.max(max, Number.EPSILON))) * height),
  }));
}

const lineTo = (points: readonly Point[]): string =>
  points.map(({ x, y }) => `L${x} ${y}`).join('');

export function linePath(values: readonly number[], max: number, frame: Frame): string {
  const points = pointsOf(values, max, frame);
  return points.length < 2 ? '' : `M${lineTo(points).slice(1)}`;
}

/** What is between the line and `under`, which is the ground where it is left out. */
export function areaPath(
  values: readonly number[],
  max: number,
  frame: Frame,
  under?: readonly number[],
): string {
  const points = pointsOf(values, max, frame);
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || points.length < 2) return '';
  const back = under
    ? lineTo([...pointsOf(under, max, frame)].reverse())
    : `L${last.x} ${frame.height}L${first.x} ${frame.height}`;
  return `M${lineTo(points).slice(1)}${back}Z`;
}

/** Runs of moments of one kind; each begins where the one before it ends, so no gap shows. */
export function runsOf<Kind>(
  values: readonly number[],
  kindOf: (value: number) => Kind,
): readonly { readonly kind: Kind; readonly from: number; readonly to: number }[] {
  const runs: { kind: Kind; from: number; to: number }[] = [];
  values.forEach((value, index) => {
    const kind = kindOf(value);
    const last = runs.at(-1);
    if (last?.kind === kind) last.to = index;
    else {
      if (last) last.to = index;
      runs.push({ kind, from: index, to: index });
    }
  });
  return runs;
}

/** A top for the graph that has room above what it shows, and does not jump with each moment. */
export function topOf(values: readonly number[], least: number): number {
  const most = Math.max(least, ...values);
  const power = 10 ** Math.floor(Math.log10(most));
  return ([1, 2, 5, 10].find((step) => step * power >= most) ?? 10) * power;
}
