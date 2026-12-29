/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, px, type ColorValue } from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import { Box, Canvas, Text, useKgxUi } from '@kgx/ui';
import type { Triple } from '../../../core/color/matrix.js';
import { useTranslation } from '../../../locale/i18n.js';
import { wheelBy } from '../../calculator/view/zoom.js';
import {
  FIRST_CAMERA,
  lookFrom,
  placeOf,
  type Camera,
  type Hull,
  type Plot,
} from '../model/gamut.js';

const LINES = 8;
const TURN = 0.008;
const STEEP = 1.45;
const ZOOM = { min: 0.5, max: 5 } as const;
/** Every second line of the ghost is enough to see its form. */
const COARSE = 2;

const AXES: Readonly<Record<Plot, readonly (readonly [string, Triple])[]>> = {
  lab: [
    ['L*', [0, 1.1, 0]],
    ['+a*', [1.12, -1, 0]],
    ['−a*', [-1.12, -1, 0]],
    ['+b*', [0, -1, -1.12]],
    ['−b*', [0, -1, 1.12]],
  ],
  xyy: [
    ['Y', [0, 1.1, 0]],
    ['x', [1.12, -1, 0]],
    ['y', [0, -1, -1.12]],
  ],
};

/** All colours of a profile as a body in space, and those of another one around it as a net. */
export function GamutPlot({
  hull,
  ghost,
  plot,
  width,
  height,
  label,
}: {
  readonly hull: Hull | null;
  readonly ghost: Hull | null;
  readonly plot: Plot;
  readonly width: number;
  readonly height: number;
  readonly label: string;
}): React.ReactElement {
  const t = useTranslation();
  const { theme } = useKgxUi();
  const [camera, setCamera] = React.useState<Camera>(FIRST_CAMERA);
  const held = React.useRef<{ x: number; y: number; from: Camera }>(undefined);
  const spots = React.useMemo(
    () => hull?.labs.map((lab) => placeOf(lab, plot)) ?? [],
    [hull, plot],
  );
  const ghosts = React.useMemo(
    () => ghost?.labs.map((lab) => placeOf(lab, plot)) ?? [],
    [ghost, plot],
  );
  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const css = (color: ColorValue): string => resolveColorToCss(color, theme, false);
      const see = lookFrom(camera, width, height);
      const line = (from: Triple, to: Triple): void => {
        const [one, other] = [see(from), see(to)];
        ctx.beginPath();
        ctx.moveTo(one.left, one.top);
        ctx.lineTo(other.left, other.top);
        ctx.stroke();
      };
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1;
      ctx.strokeStyle = css(colorToken('textPrimary', 0.1));
      for (let at = 0; at <= LINES; at += 1) {
        const by = (at / LINES) * 2 - 1;
        line([by, -1, -1], [by, -1, 1]);
        line([-1, -1, by], [1, -1, by]);
      }
      const pieces: { near: number; paint: () => void }[] = [];
      const axis = css(colorToken('textSecondary'));
      for (let at = 0; at < 12; at += 1) {
        const [from, to]: [Triple, Triple] = [
          [0, at / 6 - 1, 0],
          [0, (at + 1) / 6 - 1, 0],
        ];
        pieces.push({
          near: see(from).near,
          paint: () => {
            ctx.lineWidth = 1.2;
            ctx.strokeStyle = axis;
            line(from, to);
          },
        });
      }
      if (hull) {
        const seen = spots.map(see);
        const paint = (color: Triple, dark = 1): string =>
          `rgb(${color.map((one) => Math.round(one * 255 * dark)).join(' ')})`;
        for (const face of hull.faces) {
          const [a, b, c, d] = face.map((at) => seen[at]);
          const colors = face.map((at) => hull.colors[at] ?? [0, 0, 0]);
          if (!a || !b || !c || !d) continue;
          const mean = (part: 0 | 1 | 2): number =>
            colors.reduce((sum, color) => sum + color[part], 0) / 4;
          const color: Triple = [mean(0), mean(1), mean(2)];
          pieces.push({
            near: (a.near + b.near + c.near + d.near) / 4,
            paint: () => {
              ctx.beginPath();
              ctx.moveTo(a.left, a.top);
              for (const one of [b, c, d]) ctx.lineTo(one.left, one.top);
              ctx.closePath();
              ctx.fillStyle = paint(color);
              ctx.fill();
              ctx.lineWidth = 0.7;
              ctx.strokeStyle = paint(color, 0.88);
              ctx.stroke();
            },
          });
        }
        hull.line.slice(1).forEach((at, before) => {
          const [from, to] = [spots[before], spots[at]];
          const color = hull.colors[at];
          if (!from || !to || !color) return;
          pieces.push({
            near: see(to).near,
            paint: () => {
              ctx.lineWidth = 9;
              ctx.strokeStyle = paint(color);
              line(from, to);
            },
          });
        });
      }
      pieces.sort((one, other) => one.near - other.near).forEach(({ paint }) => paint());

      if (ghost) {
        // The net lies over all: what of it is behind the body is seen through it.
        const seen = ghosts.map(see);
        const side = Math.round(Math.sqrt(ghost.faces.length / 6));
        ctx.lineWidth = 1;
        ctx.strokeStyle = css(colorToken('textPrimary', 0.38));
        ctx.fillStyle = css(colorToken('textPrimary', 0.012));
        ghost.faces.forEach(([a, b, c, d], at) => {
          const [row, column] = [Math.floor((at % (side * side)) / side), at % side];
          const [one, two, three, four] = [seen[a], seen[b], seen[c], seen[d]];
          if (!one || !two || !three || !four) return;
          ctx.beginPath();
          ctx.moveTo(one.left, one.top);
          for (const next of [two, three, four]) ctx.lineTo(next.left, next.top);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          if (row % COARSE === 0) {
            ctx.moveTo(one.left, one.top);
            ctx.lineTo(two.left, two.top);
          }
          if (column % COARSE === 0) {
            ctx.moveTo(one.left, one.top);
            ctx.lineTo(four.left, four.top);
          }
          ctx.stroke();
        });
        ghost.line.slice(1).forEach((at, before) => {
          const [from, to] = [ghosts[before], ghosts[at]];
          if (from && to) line(from, to);
        });
      }
    },
    [camera, width, height, theme, hull, ghost, spots, ghosts],
  );
  const zoom = (by: number): void =>
    setCamera((now) => ({ ...now, zoom: Math.min(ZOOM.max, Math.max(ZOOM.min, now.zoom * by)) }));
  const turn = (across: number, down: number): void =>
    setCamera((now) => ({
      ...now,
      turn: now.turn + across,
      tilt: Math.min(STEEP, Math.max(-STEEP, now.tilt + down)),
    }));
  const see = lookFrom(camera, width, height);
  return (
    <Box
      role="img"
      ariaLabel={label}
      tabIndex={0}
      onKeyDown={(event) => {
        const { key } = event;
        if (event.metaKey || event.ctrlKey) return;
        if (key === 'ArrowLeft') turn(-0.12, 0);
        else if (key === 'ArrowRight') turn(0.12, 0);
        else if (key === 'ArrowUp') turn(0, -0.12);
        else if (key === 'ArrowDown') turn(0, 0.12);
        else if (key === '+' || key === '=') zoom(1.2);
        else if (key === '-') zoom(1 / 1.2);
        else return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onWheelEvent={(event) => {
        event.preventDefault();
        event.stopPropagation?.();
        zoom(1 / wheelBy(event));
      }}
      onPointerDownEvent={(event) => {
        event.setPointerCapture();
        held.current = { x: event.clientX, y: event.clientY, from: camera };
      }}
      onPointerMoveEvent={({ clientX, clientY }) => {
        const { current } = held;
        if (!current) return;
        setCamera({
          ...current.from,
          turn: current.from.turn + (clientX - current.x) * TURN,
          tilt: Math.min(STEEP, Math.max(-STEEP, current.from.tilt + (clientY - current.y) * TURN)),
        });
      }}
      onPointerUpEvent={() => (held.current = undefined)}
      onPointerCancel={() => (held.current = undefined)}
      style={{
        layout: { position: 'relative', width: px(width), height: px(height), overflow: 'hidden' },
        cursor: 'grab',
      }}
    >
      <Canvas width={width} height={height} onDraw={draw} />
      {AXES[plot].map(([name, at]) => {
        const { left, top } = see(at);
        return (
          <Box
            key={name}
            style={{
              layout: { position: 'absolute', inset: { left: px(left - 8), top: px(top - 7) } },
              pointerEvents: 'none',
            }}
          >
            <Text size={10.5} tone="secondary">
              {name}
            </Text>
          </Box>
        );
      })}
      {!hull && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(0), top: px(height / 2 - 8) },
              width: px(width),
            },
          }}
        >
          <Text size={12} tone="muted" style={{ typography: { align: 'center' } }}>
            {t('This profile does not describe a range of colors.')}
          </Text>
        </Box>
      )}
    </Box>
  );
}
