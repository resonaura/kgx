/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { resolveColorToCss } from '@kgx/host';
import { colorToken } from '@kgx/ir';
import { BAR } from '@kgx/shell';
import { Canvas, Row, Text, useKgxUi } from '@kgx/ui';
import {
  formatSystemDate,
  formatSystemTime,
  useSystemNow,
  useSystemTimeLocale,
} from '../locale/system.js';
import { wallDate } from '../locale/zones.js';
import { useShellSelector } from '../view/context.js';

export const BarClock = React.memo(function BarClock() {
  const s = useSystemTimeLocale();
  const menu = useShellSelector((state) => state.wishes.menu);
  const { viewport, theme } = useKgxUi();
  const now = useSystemNow(menu.seconds || menu.flash);
  const date = menu.date === 'always' || (menu.date === 'space' && viewport.width >= 820);
  const prefix =
    date || menu.weekday
      ? formatSystemDate(s, now, {
          weekday: menu.weekday ? 'short' : undefined,
          day: date ? 'numeric' : undefined,
          month: date ? 'short' : undefined,
        })
      : '';
  const time = formatSystemTime(s, now, {
    seconds: menu.seconds,
    period: menu.period,
    flash: menu.flash && !viewport.reducedMotion,
  });
  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const wall = wallDate(now, s.timeZone);
      ctx.clearRect(0, 0, 18, 18);
      ctx.strokeStyle = resolveColorToCss(colorToken('textPrimary'), theme, false);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(9, 9, 8, 0, 2 * Math.PI);
      ctx.stroke();
      for (const [turn, r] of [
        [(wall.getUTCHours() + wall.getUTCMinutes() / 60) / 12, 4],
        [wall.getUTCMinutes() / 60, 6],
      ]) {
        ctx.beginPath();
        ctx.moveTo(9, 9);
        ctx.lineTo(9 + r * Math.sin(turn * 2 * Math.PI), 9 - r * Math.cos(turn * 2 * Math.PI));
        ctx.stroke();
      }
    },
    [theme, now, s.timeZone],
  );
  return (
    <Row gapPx={4}>
      <Text
        size={BAR.font}
        weight={500}
        style={{ typography: { whiteSpace: 'nowrap', color: colorToken('textPrimary') } }}
      >
        {[prefix, menu.analog ? '' : time].filter(Boolean).join('  ')}
      </Text>
      {menu.analog && <Canvas width={18} height={18} aria-label={time} onDraw={draw} />}
    </Row>
  );
});
