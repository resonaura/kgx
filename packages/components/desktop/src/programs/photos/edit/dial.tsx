/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent, HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, px } from '@kgx/ir';
import { Box, Canvas } from '@kgx/ui';
import { GRAPH, useCss } from './graph.js';

const HIGH = 92;
const ROUND = 190;
/** How far the wheel goes round for one degree of the photo. */
const STEP = (1.7 * Math.PI) / 180;

/** A wheel with marks that is turned under a needle. */
export function Dial({
  label,
  value,
  reach,
  onTurn,
  onLetGo,
}: {
  readonly label: string;
  readonly value: number;
  readonly reach: number;
  readonly onTurn: (value: number) => void;
  readonly onLetGo: () => void;
}): React.ReactElement {
  const css = useCss();
  const held = React.useRef<{ readonly x: number; readonly value: number } | null>(null);
  const turn = (next: number): void => {
    // Straight is easy to come back to.
    const stopped = Math.abs(next) < 0.35 ? 0 : Math.round(next * 10) / 10;
    onTurn(Math.max(-reach, Math.min(reach, stopped)));
  };
  const release = (): void => {
    if (held.current) onLetGo();
    held.current = null;
  };
  const keys = (event: HostKeyEvent): void => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (by === undefined && event.key !== 'Home') return;
    event.preventDefault();
    event.stopPropagation();
    turn(by === undefined ? 0 : value + by * (event.shiftKey === true ? 5 : 0.5));
    onLetGo();
  };
  const paint = React.useCallback(
    (ctx: CanvasRenderingContext2D) => {
      ctx.clearRect(0, 0, GRAPH, HIGH);
      const middle = { x: GRAPH / 2, y: 30 + ROUND };
      ctx.textAlign = 'center';
      ctx.lineCap = 'round';
      for (let mark = -reach; mark <= reach; mark += 1) {
        const angle = (mark - value) * STEP;
        if (Math.abs(angle) > 0.66) continue;
        const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
        const large = mark % 5 === 0;
        const long = mark % 10 === 0 ? 13 : large ? 10 : 6;
        const fade = 1 - (Math.abs(angle) / 0.68) ** 2;
        ctx.strokeStyle = css(colorToken('textPrimary', (large ? 0.85 : 0.4) * fade));
        ctx.lineWidth = large ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(middle.x + sin * ROUND, middle.y - cos * ROUND);
        ctx.lineTo(middle.x + sin * (ROUND - long), middle.y - cos * (ROUND - long));
        ctx.stroke();
        if (mark % 10 !== 0) continue;
        ctx.save();
        ctx.translate(middle.x + sin * (ROUND - 27), middle.y - cos * (ROUND - 27));
        ctx.rotate(angle);
        ctx.font = '600 10px Inter, sans-serif';
        ctx.fillStyle = css(colorToken('textSecondary', fade));
        ctx.fillText(String(mark), 0, 4);
        ctx.restore();
      }
      ctx.fillStyle = css(colorToken('accent'));
      ctx.beginPath();
      ctx.moveTo(middle.x, 27);
      ctx.lineTo(middle.x + 5, 18);
      ctx.lineTo(middle.x - 5, 18);
      ctx.closePath();
      ctx.fill();
      ctx.font = '700 13px Inter, sans-serif';
      ctx.fillStyle = css(colorToken(value === 0 ? 'textSecondary' : 'textPrimary'));
      ctx.fillText(`${value.toFixed(1)}°`, middle.x, 13);
    },
    [css, value, reach],
  );
  return (
    <Box
      role="slider"
      tabIndex={0}
      ariaLabel={label}
      ariaValueMin={-reach}
      ariaValueMax={reach}
      ariaValueNow={value}
      onKeyDown={keys}
      onPointerDownEvent={(event: HostSurfacePointerEvent) => {
        event.setPointerCapture();
        held.current = { x: event.clientX, value };
      }}
      onPointerMoveEvent={(event: HostSurfacePointerEvent) => {
        const { current } = held;
        if (current) turn(current.value - (event.clientX - current.x) / (ROUND * STEP));
      }}
      onPointerUpEvent={release}
      onPointerCancel={release}
      style={{ layout: { width: px(GRAPH), height: px(HIGH) }, cursor: 'ew-resize' }}
    >
      <Canvas
        width={GRAPH}
        height={HIGH}
        onDraw={paint}
        style={{ layout: { width: px(GRAPH), height: px(HIGH) }, pointerEvents: 'none' }}
      />
    </Box>
  );
}
