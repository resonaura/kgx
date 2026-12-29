/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, SolidMaterial } from '@kgx/ir';
import { Box, SegmentedControl, Slider } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { curveAt } from '../../viewer/grade/tones.js';
import type { CurvePoint, MarkupPoint, RgbHistogram, ToneCurves } from '../../viewer/types.js';
import type { PhotoDesk } from '../desk.js';
import { drawHill, FIELD, Graph, type Drawing } from './graph.js';

type Line = keyof ToneCurves;
const CURVE = 170;
const NEAR = 0.05;
const INKS = {
  all: colorToken('textPrimary'),
  red: colorToken('critical'),
  green: colorToken('success'),
  blue: colorToken('accent'),
} as const;
const within = (value: number, low = 0, high = 1): number => Math.max(low, Math.min(high, value));

/** One of the colours of light, as a sign. */
const Drop = ({ line, name }: { readonly line: Line; readonly name: string }) => (
  <Box
    role="img"
    ariaLabel={name}
    style={{
      layout: { width: px(11), height: px(11) },
      corners: corners(6, 'round'),
      material: new SolidMaterial(INKS[line]),
    }}
  />
);

const hillOf = (histogram: RgbHistogram, line: Line): Uint32Array =>
  ({ all: histogram.luma, red: histogram.r, green: histogram.g, blue: histogram.b })[line];

/** A line of points from dark to light. A press puts a point on it, and one pulled out is gone. */
export function CurvesPart({
  desk,
  curves,
  histogram,
}: {
  readonly desk: PhotoDesk;
  readonly curves: ToneCurves;
  readonly histogram: RgbHistogram | null;
}): React.ReactElement {
  const t = useTranslation();
  const [line, setLine] = React.useState<Line>('all');
  const points = curves[line];
  const held = React.useRef(0);
  const put = (next: readonly CurvePoint[]): void =>
    desk.updatePhotoEdit(
      (prev) => ({ ...prev, curves: { ...prev.curves, [line]: next } }),
      `curve ${line}`,
    );
  const hold = ({ x, y: down }: MarkupPoint): boolean => {
    const y = 1 - down;
    const near = points.findIndex((point) => Math.hypot(point.x - x, point.y - y) < NEAR);
    if (near >= 0) {
      held.current = near;
      return true;
    }
    if (Math.abs(curveAt(points, x) - y) > 0.12) return false;
    const next = [...points, { x: within(x), y: within(y) }].toSorted((a, b) => a.x - b.x);
    held.current = next.findIndex((point) => point.x === within(x));
    put(next);
    return true;
  };
  const pull = ({ x, y: down }: MarkupPoint): void => {
    const at = held.current;
    const between = at > 0 && at < points.length - 1;
    if (between && (down < -0.25 || down > 1.25)) {
      put(points.filter((_, index) => index !== at));
      held.current = -1;
      return;
    }
    if (at < 0) return;
    const low = (points[at - 1]?.x ?? -0.01) + 0.01;
    const high = (points[at + 1]?.x ?? 1.01) - 0.01;
    put(
      points.map((point, index) =>
        index === at ? { x: within(x, low, high), y: within(1 - down) } : point,
      ),
    );
  };
  const draw = React.useCallback<Drawing>(
    (ctx, css) => {
      if (histogram) {
        const color = css(colorToken('textPrimary', 0.16));
        drawHill(ctx, histogram, hillOf(histogram, line), color, FIELD, CURVE);
      }
      ctx.strokeStyle = css(colorToken('separator'));
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const part of [0.25, 0.5, 0.75]) {
        ctx.moveTo(part * FIELD, 0);
        ctx.lineTo(part * FIELD, CURVE);
        ctx.moveTo(0, part * CURVE);
        ctx.lineTo(FIELD, part * CURVE);
      }
      ctx.stroke();
      const ink = css(INKS[line]);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let x = 0; x <= FIELD; x += 2) {
        const y = CURVE * (1 - curveAt(points, x / FIELD));
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      for (const { x, y } of points) {
        ctx.beginPath();
        ctx.arc(x * FIELD, (1 - y) * CURVE, 4, 0, Math.PI * 2);
        ctx.fillStyle = css(colorToken('surface'));
        ctx.fill();
        ctx.stroke();
      }
    },
    [histogram, line, points],
  );
  return (
    <>
      <SegmentedControl<Line>
        size="sm"
        aria-label={t('Color Channel')}
        value={line}
        onChange={setLine}
        items={[
          { value: 'all', label: 'RGB' },
          { value: 'red', label: <Drop line="red" name={t('Red')} /> },
          { value: 'green', label: <Drop line="green" name={t('Green')} /> },
          { value: 'blue', label: <Drop line="blue" name={t('Blue')} /> },
        ]}
      />
      <Graph
        label={t('Curves')}
        height={CURVE}
        draw={draw}
        onHold={hold}
        onPull={pull}
        onLetGo={() => desk.settle()}
      />
    </>
  );
}

/** Which value becomes black, which white, and what lies in the middle of them. */
export function LevelsPart({
  desk,
  levels,
  histogram,
}: {
  readonly desk: PhotoDesk;
  readonly levels: { readonly black: number; readonly middle: number; readonly white: number };
  readonly histogram: RgbHistogram | null;
}): React.ReactElement {
  const t = useTranslation();
  const put = (patch: Partial<typeof levels>, last = false): void => {
    desk.updatePhotoEdit(
      (prev) => ({ ...prev, levels: { ...prev.levels, ...patch } }),
      `levels ${Object.keys(patch).join()}`,
    );
    if (last) desk.settle();
  };
  const { black, middle, white } = levels;
  /** The middle lies where half of the light is. */
  const grey = black + (white - black) * 0.5 ** middle;
  const held = React.useRef<'black' | 'middle' | 'white'>('black');
  const high = 92;
  const draw = React.useCallback<Drawing>(
    (ctx, css) => {
      if (histogram)
        for (const [bins, color] of [
          [histogram.luma, colorToken('textPrimary', 0.24)],
          [histogram.r, colorToken('critical', 0.3)],
          [histogram.g, colorToken('success', 0.3)],
          [histogram.b, colorToken('accent', 0.3)],
        ] as const)
          drawHill(ctx, histogram, bins, css(color), FIELD, high - 14);
      for (const [value, fill] of [
        [black, colorToken('surface')],
        [grey, colorToken('textSecondary')],
        [white, colorToken('textPrimary')],
      ] as const) {
        const x = Math.max(5, Math.min(FIELD - 5, (value / 255) * FIELD));
        ctx.strokeStyle = css(colorToken('textPrimary', 0.5));
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, high - 13);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, high - 14);
        ctx.lineTo(x + 5, high - 2);
        ctx.lineTo(x - 5, high - 2);
        ctx.closePath();
        ctx.fillStyle = css(fill);
        ctx.fill();
        ctx.stroke();
      }
    },
    [histogram, black, grey, white],
  );
  const pull = ({ x }: MarkupPoint): void => {
    const value = within(x) * 255;
    if (held.current === 'black') put({ black: Math.round(Math.min(value, white - 8)) });
    else if (held.current === 'white') put({ white: Math.round(Math.max(value, black + 8)) });
    else {
      const part = within((value - black) / (white - black), 0.03, 0.97);
      put({ middle: within(Math.log(part) / Math.log(0.5), 0.2, 5) });
    }
  };
  return (
    <>
      <Graph
        label={t('Levels')}
        height={high}
        draw={draw}
        onHold={({ x }) => {
          const value = x * 255;
          const [near] = (
            [
              ['black', black],
              ['middle', grey],
              ['white', white],
            ] as const
          ).toSorted((a, b) => Math.abs(a[1] - value) - Math.abs(b[1] - value));
          if (!near) return false;
          held.current = near[0];
          return true;
        }}
        onPull={pull}
        onLetGo={() => desk.settle()}
      />
      <Slider
        label={t('Black Point')}
        valueLabel={String(black)}
        min={0}
        max={247}
        step={1}
        value={black}
        onChange={(next) => put({ black: Math.min(next, white - 8) })}
        onChangeEnd={() => desk.settle()}
      />
      <Slider
        label={t('White Point')}
        valueLabel={String(white)}
        min={8}
        max={255}
        step={1}
        value={white}
        onChange={(next) => put({ white: Math.max(next, black + 8) })}
        onChangeEnd={() => desk.settle()}
      />
    </>
  );
}
