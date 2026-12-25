/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, px, type ColorValue } from '@kgx/ir';
import { resolveColorToCss, resolveColorToSrgb } from '@kgx/host';
import { Box, Canvas, Text, useKgxUi, WINDOW_HEADER_HEIGHT } from '@kgx/ui';
import type { Size } from '../formulas/plot.js';
import {
  facesOf,
  FIRST_CAMERA,
  lightOf,
  look,
  type Camera,
  type Face,
  type Spot,
} from '../formulas/solid.js';
import { showNumber } from '../model/numbers.js';
import type { Drawn } from './graph.js';
import { wheelBy, ZoomButtons } from './zoom.js';

/** Each axis is drawn in pieces, so that a surface may hide a part of it. */
const PIECES = 20;
const LINES = 10;
const SHADES = 32;

const AXES: readonly (readonly [string, Spot])[] = [
  ['x', [1, 0, 0]],
  ['y', [0, 1, 0]],
  ['z', [0, 0, 1]],
];
const along = ([x, y, z]: Spot, by: number): Spot => [x * by, y * by, z * by];

/** The faces are counted again when the curve or the reach is another, and not at each turn. */
function useFaces(curves: readonly Drawn[], reach: number) {
  const kept = React.useRef(new Map<Drawn['curve'], { reach: number; faces: readonly Face[] }>());
  return React.useMemo(() => {
    const next: typeof kept.current = new Map();
    const all = curves.map(({ curve, color }) => {
      const old = kept.current.get(curve);
      const one = old?.reach === reach ? old : { reach, faces: facesOf(curve, reach) };
      next.set(curve, one);
      return {
        color,
        ruled: curve.kind === 'surface',
        faces: one.faces.map((face) => ({ face, light: lightOf(face) })),
      };
    });
    kept.current = next;
    return all;
  }, [curves, reach]);
}

/** Surfaces in space. They are turned by a drag and made larger by a wheel. */
export function SolidGraph({
  curves,
  size,
}: {
  readonly curves: readonly Drawn[];
  readonly size: Size;
}) {
  const { theme } = useKgxUi();
  const [camera, setCamera] = React.useState<Camera>(FIRST_CAMERA);
  const held = React.useRef<{ readonly x: number; readonly y: number; readonly from: Camera }>(
    undefined,
  );
  const { reach } = camera;
  const solids = useFaces(curves, reach);
  const see = React.useMemo(() => look(camera, size), [camera, size]);

  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const css = (color: ColorValue): string => resolveColorToCss(color, theme, false);
      const line = (from: Spot, to: Spot): void => {
        const [one, other] = [see(from), see(to)];
        ctx.beginPath();
        ctx.moveTo(one.left, one.top);
        ctx.lineTo(other.left, other.top);
        ctx.stroke();
      };
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1;
      ctx.strokeStyle = css(colorToken('borderSubtle'));
      for (let at = 0; at <= LINES; at += 1) {
        const by = (at / LINES) * 2 * reach - reach;
        line([by, -reach, 0], [by, reach, 0]);
        line([-reach, by, 0], [reach, by, 0]);
      }
      const axis = css(colorToken('textSecondary'));
      const pieces = AXES.flatMap(([, way]) =>
        Array.from({ length: PIECES }, (_, at) => {
          const from = along(way, ((at / PIECES) * 2 - 1) * reach);
          const to = along(way, (((at + 1) / PIECES) * 2 - 1) * reach);
          return {
            // An axis that lies in a surface is seen.
            near: (see(from).near + see(to).near) / 2 + 0.03,
            paint: () => {
              ctx.lineWidth = 1.4;
              ctx.strokeStyle = axis;
              line(from, to);
            },
          };
        }),
      );
      const faces = solids.flatMap(({ color, ruled, faces: all }) => {
        const [red, green, blue] = resolveColorToSrgb(color, theme);
        const shades = Array.from({ length: SHADES + 1 }, (_, step) => {
          const shade = (light: number): string =>
            `rgb(${[red, green, blue].map((one) => Math.round(one * light)).join(' ')})`;
          const light = 1 - 0.62 * (1 - step / SHADES);
          return { fill: shade(light), edge: shade(ruled ? light * 0.86 : light) };
        });
        return all.map(({ face, light }) => {
          const corners = face.map(see);
          const { fill, edge } = shades[Math.round(light * SHADES)] ?? { fill: '', edge: '' };
          return {
            near: corners.reduce((sum, { near }) => sum + near, 0) / corners.length,
            paint: () => {
              ctx.beginPath();
              corners.forEach(({ left, top }, index) =>
                index === 0 ? ctx.moveTo(left, top) : ctx.lineTo(left, top),
              );
              ctx.closePath();
              ctx.fillStyle = fill;
              ctx.fill();
              // Without an edge a face lets the one behind it through where two of them meet.
              ctx.lineWidth = 0.7;
              ctx.strokeStyle = edge;
              ctx.stroke();
            },
          };
        });
      });
      for (const { paint } of [...faces, ...pieces].sort((one, other) => one.near - other.near)) {
        paint();
      }
    },
    [see, solids, reach, theme],
  );

  const zoom = (by: number): void =>
    setCamera((now) => ({ ...now, reach: Math.min(1e6, Math.max(1e-3, now.reach * by)) }));

  return (
    <Box
      role="img"
      ariaLabel={`A graph in space of ${curves.length}`}
      dataKind="calculator-solid"
      onPointerDownEvent={(event) => {
        // The window is moved by its top.
        if (event.button !== 0 || event.clientY - event.rect.top < WINDOW_HEADER_HEIGHT) return;
        event.setPointerCapture();
        held.current = { x: event.clientX, y: event.clientY, from: camera };
      }}
      onPointerMoveEvent={(event) => {
        const { current } = held;
        if (!current) return;
        const { x, y, from } = current;
        setCamera((now) => ({
          ...now,
          turn: from.turn + (event.clientX - x) * 0.01,
          tilt: Math.max(-1.55, Math.min(1.55, from.tilt + (event.clientY - y) * 0.01)),
        }));
      }}
      onPointerUpEvent={(event) => {
        held.current = undefined;
        event.releasePointerCapture();
      }}
      onPointerCancel={() => {
        held.current = undefined;
      }}
      onWheelEvent={(event) => {
        event.preventDefault();
        event.stopPropagation?.();
        zoom(wheelBy(event));
      }}
      style={{
        layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' },
        cursor: 'default',
      }}
    >
      <Box style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}>
        <Canvas width={size.width} height={size.height} onDraw={draw} aria-label="Surfaces" />
      </Box>
      {AXES.map(([name, way]) => {
        const { left, top } = see(along(way, reach * 1.12));
        return (
          <Box
            key={name}
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(left - 30), top: px(top - 8) },
                width: px(60),
                display: 'flex',
                direction: 'column',
                alignItems: 'center',
              },
              pointerEvents: 'none',
            }}
          >
            <Text size={12} tone="secondary" style={{ typography: { whiteSpace: 'nowrap' } }}>
              {`${name} ${showNumber(Number(reach.toPrecision(2)), { places: 3, commas: false })}`}
            </Text>
          </Box>
        );
      })}
      <ZoomButtons zoom={zoom} home={() => setCamera(FIRST_CAMERA)} />
    </Box>
  );
}
