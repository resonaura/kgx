/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial, type ColorValue } from '@kgx/ir';
import { resolveColorToCss, type HostSurfacePointerEvent } from '@kgx/host';
import { Box, Text, useKgxUi, VectorGraphic, WINDOW_HEADER_HEIGHT } from '@kgx/ui';
import type { Curve } from '../formulas/lines.js';
import {
  FIRST_VIEW,
  pathAround,
  pathOf,
  stepOf,
  ticks,
  toPlane,
  toScreen,
  zoom,
  type Size,
  type View,
} from '../formulas/plot.js';
import { marksOf } from '../formulas/work.js';
import { showNumber } from '../model/numbers.js';
import { wheelBy, ZoomButtons } from './zoom.js';
import { useTranslation } from '../../../locale/i18n.js';

export interface Drawn {
  readonly id: number;
  readonly color: ColorValue;
  readonly curve: Curve;
}

const NEAR = 9;
const REACH = 40;
const short = (value: number): string => showNumber(value, { places: 4, commas: false });

/** A curve is drawn again only when it, the view or the size is another. */
const CurvePath = React.memo(function CurvePath({
  curve,
  color,
  view,
  size,
}: {
  readonly curve: Curve;
  readonly color: string;
  readonly view: View;
  readonly size: Size;
}) {
  const d = React.useMemo(
    () =>
      curve.kind === 'line'
        ? pathOf(curve.work, view, size)
        : curve.kind === 'around'
          ? pathAround(curve.work, view, size)
          : '',
    [curve, view, size],
  );
  return (
    <Box style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}>
      <VectorGraphic
        ariaHidden
        preserveColors
        viewWidth={size.width}
        viewHeight={size.height}
        width={size.width}
        height={size.height}
        paths={[
          {
            d,
            fill: 'none',
            stroke: color,
            strokeWidth: 2.2,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
          },
        ]}
      />
    </Box>
  );
});

function Dot({
  left,
  top,
  size,
  color,
}: {
  readonly left: number;
  readonly top: number;
  readonly size: number;
  readonly color: ColorValue;
}) {
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(left - size / 2), top: px(top - size / 2) },
          width: px(size),
          height: px(size),
        },
        corners: corners(size / 2, 'round'),
        material: new SolidMaterial(color),
        border: { width: 1.5, style: 'solid', color: colorToken('surface') },
        pointerEvents: 'none',
      }}
    />
  );
}

/** The curves on a grid. It is moved by a drag and made larger by a wheel. */
export function Graph({
  curves,
  chosen,
  size,
}: {
  readonly curves: readonly Drawn[];
  /** The line that is written: its zeros and turns have marks. */
  readonly chosen: number;
  readonly size: Size;
}) {
  const t = useTranslation();
  const { theme } = useKgxUi();
  const [view, setView] = React.useState<View>(FIRST_VIEW);
  const [over, setOver] = React.useState<{ readonly left: number; readonly top: number } | null>(
    null,
  );
  const held = React.useRef<{ readonly x: number; readonly y: number; readonly view: View }>(
    undefined,
  );
  const box = React.useRef({ left: 0, top: 0 });
  const css = (color: ColorValue): string => resolveColorToCss(color, theme, false);

  const step = stepOf(view.unit);
  const [low, high] = [toPlane(view, size, 0, size.height), toPlane(view, size, size.width, 0)];
  const columns = ticks(low.x, high.x, step);
  const rows = ticks(low.y, high.y, step);
  const zero = toScreen(view, size, 0, 0);
  const grid = [
    ...columns.map((x) => `M${toScreen(view, size, x, 0).left.toFixed(1)} 0V${size.height}`),
    ...rows.map((y) => `M0 ${toScreen(view, size, 0, y).top.toFixed(1)}H${size.width}`),
  ].join('');
  const axes = `M${zero.left.toFixed(1)} 0V${size.height}M0 ${zero.top.toFixed(1)}H${size.width}`;

  const main = curves.find(({ id }) => id === chosen) ?? curves[0];
  const work = main?.curve.kind === 'line' ? main.curve.work : undefined;
  const marks = React.useMemo(
    () => (work ? marksOf(work, low.x, high.x).slice(0, 24) : []),
    [work, low.x, high.x],
  );

  /** What of a curve is under the pointer. */
  const found = ((): {
    readonly x: number;
    readonly y: number;
    readonly color: ColorValue;
  } | null => {
    if (!over || held.current) return null;
    const { x } = toPlane(view, size, over.left, over.top);
    const mark = marks.find((one) => {
      const at = toScreen(view, size, one.x, one.y);
      return Math.hypot(at.left - over.left, at.top - over.top) < NEAR;
    });
    if (mark && main) return { x: mark.x, y: mark.y, color: main.color };
    const near = curves
      .flatMap(({ curve, color }) => {
        if (curve.kind !== 'line') return [];
        const y = curve.work(x);
        const far = Math.abs(toScreen(view, size, x, y).top - over.top);
        return far < REACH ? [{ x, y, color, far }] : [];
      })
      .sort((one, other) => one.far - other.far);
    return near[0] ?? null;
  })();
  const at = found && toScreen(view, size, found.x, found.y);

  const place = ({ clientX, clientY, rect }: HostSurfacePointerEvent) => {
    box.current = { left: rect.left, top: rect.top };
    return { left: clientX - rect.left, top: clientY - rect.top };
  };
  const middle = (by: number): void =>
    setView((now) => zoom(now, size, by, size.width / 2, size.height / 2));

  return (
    <Box style={{ layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' } }}>
      <Box
        role="img"
        ariaLabel={
          curves.length === 0
            ? t('An empty graph')
            : t('Graph, curves: {count}', { count: curves.length })
        }
        dataKind="calculator-graph"
        onPointerDownEvent={(event) => {
          // The window is moved by its top.
          if (event.button !== 0 || event.clientY - event.rect.top < WINDOW_HEADER_HEIGHT) return;
          event.setPointerCapture();
          held.current = { x: event.clientX, y: event.clientY, view };
          setOver(null);
        }}
        onPointerMoveEvent={(event) => {
          const { current } = held;
          if (!current) {
            setOver(place(event));
            return;
          }
          const { unit, x, y } = current.view;
          setView({
            unit,
            x: x - (event.clientX - current.x) * unit,
            y: y + (event.clientY - current.y) * unit,
          });
        }}
        onPointerUpEvent={(event) => {
          held.current = undefined;
          event.releasePointerCapture();
          setOver(place(event));
        }}
        onPointerCancel={() => {
          held.current = undefined;
        }}
        onPointerLeave={() => setOver(null)}
        onWheelEvent={(event) => {
          event.preventDefault();
          event.stopPropagation?.();
          const left = event.clientX - box.current.left;
          const top = event.clientY - box.current.top;
          const by = wheelBy(event);
          setView((now) => zoom(now, size, by, left, top));
        }}
        style={{
          layout: {
            position: 'absolute',
            inset: insets(0),
            overflow: 'hidden',
          },
          cursor: 'default',
        }}
      >
        <Box style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}>
          <VectorGraphic
            ariaHidden
            preserveColors
            viewWidth={size.width}
            viewHeight={size.height}
            width={size.width}
            height={size.height}
            paths={[
              { d: grid, fill: 'none', stroke: css(colorToken('borderSubtle')), strokeWidth: 1 },
              { d: axes, fill: 'none', stroke: css(colorToken('textSecondary')), strokeWidth: 1.2 },
            ]}
          />
        </Box>
        {columns.map((x) => {
          const { left } = toScreen(view, size, x, 0);
          return x === 0 || left < 20 || left > size.width - 20 ? null : (
            <Box
              key={`x${x}`}
              style={{
                layout: {
                  position: 'absolute',
                  // The numbers stay in sight when their axis is not.
                  inset: {
                    left: px(left - 30),
                    top: px(Math.max(56, Math.min(size.height - 18, zero.top + 3))),
                  },
                  width: px(60),
                  display: 'flex',
                  alignItems: 'center',
                  direction: 'column',
                },
                pointerEvents: 'none',
              }}
            >
              <Text size={10.5} tone="secondary">
                {short(x)}
              </Text>
            </Box>
          );
        })}
        {rows.map((y) => {
          const { top } = toScreen(view, size, 0, y);
          return y === 0 || top < 56 || top > size.height - 12 ? null : (
            <Box
              key={`y${y}`}
              style={{
                layout: {
                  position: 'absolute',
                  inset: {
                    left: px(Math.max(6, Math.min(size.width - 40, zero.left + 5))),
                    top: px(top - 7),
                  },
                },
                pointerEvents: 'none',
              }}
            >
              <Text size={10.5} tone="secondary">
                {short(y)}
              </Text>
            </Box>
          );
        })}
        {curves.map(({ id, curve, color }) => (
          <CurvePath key={id} curve={curve} color={css(color)} view={view} size={size} />
        ))}
        {marks.map(({ x, y }) => {
          const { left, top } = toScreen(view, size, x, y);
          return top < 0 || top > size.height ? null : (
            <Dot
              key={`${x} ${y}`}
              left={left}
              top={top}
              size={8}
              color={colorToken('textSecondary')}
            />
          );
        })}
        {found && at && (
          <>
            <Dot left={at.left} top={at.top} size={11} color={found.color} />
            <Box
              style={{
                layout: {
                  position: 'absolute',
                  inset: {
                    left: px(Math.max(6, Math.min(size.width - 130, at.left + 10))),
                    top: px(Math.max(56, Math.min(size.height - 30, at.top - 30))),
                  },
                  padding: insets(3, 8),
                },
                corners: corners(11, 'round'),
                material: new SolidMaterial(colorToken('surfaceElevated')),
                shadows: [{ offsetX: 0, offsetY: 1, blurRadius: 5, color: rgba(0, 0, 0, 0.25) }],
                pointerEvents: 'none',
              }}
            >
              <Text
                size={12}
                weight={500}
                style={{ typography: { tabularNums: true, whiteSpace: 'nowrap' } }}
              >
                {`${short(found.x)}, ${short(found.y)}`}
              </Text>
            </Box>
          </>
        )}
      </Box>
      <ZoomButtons zoom={middle} home={() => setView(FIRST_VIEW)} />
    </Box>
  );
}
