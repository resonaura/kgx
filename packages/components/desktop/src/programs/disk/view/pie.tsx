/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken } from '@kgx/ir';
import { useTranslation } from '../../../locale/i18n.js';
import { useCss } from '../../photos/edit/graph.js';
import { Drawing } from '../../voice/view/drawing.js';
import { hueAt } from '../plan/bar.js';
import { moveBorder, type Plan } from '../plan/parts.js';

const SIZE = 236;
const TURN = Math.PI * 2;
/** How near to a handle a press has to be, in px. */
const NEAR = 18;

interface Border {
  readonly at: number;
  /** From the top, as the hands of a clock go. */
  readonly angle: number;
}

/** Where each part ends, for those whose end can be moved. */
export function bordersOf(plan: Plan): readonly Border[] {
  let sum = plan.lead;
  return plan.slices.flatMap(({ bytes, gap, fixed }, at) => {
    const end = sum + bytes;
    sum = end + gap;
    return fixed ? [] : [{ at, angle: (end / plan.bytes) * TURN }];
  });
}

const pointAt = (angle: number, radius: number): readonly [x: number, y: number] => [
  SIZE / 2 + Math.sin(angle) * radius,
  SIZE / 2 - Math.cos(angle) * radius,
];

/** The parts of a disk as a pie. The borders between them can be pulled around. */
export function Pie({
  plan,
  chosen,
  words,
  onChoose,
  onChange,
}: {
  readonly plan: Plan;
  readonly chosen: string | null;
  readonly words: (bytes: number) => string;
  readonly onChoose: (key: string | null) => void;
  readonly onChange: (plan: Plan) => void;
}): React.ReactElement {
  const t = useTranslation();
  const css = useCss();
  const radius = SIZE / 2 - 14;
  const held = React.useRef<{ at: number; plan: Plan; from: number; turned: number } | null>(null);
  const borders = bordersOf(plan);
  const at = plan.slices.findIndex(({ key }) => key === chosen);
  const slice = plan.slices[at];
  const angleAt = (x: number, y: number): number =>
    (Math.atan2(x - SIZE / 2, SIZE / 2 - y) + TURN) % TURN;
  const pull = (x: number, y: number): void => {
    const { current } = held;
    if (!current) return;
    // Summed up in small steps, so that a hand may go past the top.
    const now = angleAt(x, y);
    let step = now - current.from;
    if (step > Math.PI) step -= TURN;
    if (step < -Math.PI) step += TURN;
    current.from = now;
    current.turned += step;
    onChange(moveBorder(current.plan, current.at, (current.turned / TURN) * current.plan.bytes));
  };
  return (
    <Drawing
      width={SIZE}
      height={SIZE}
      moves={false}
      label={t('Partitions')}
      value={slice?.bytes ?? 0}
      most={plan.bytes}
      words={slice ? `${slice.name}, ${words(slice.bytes)}` : t('Free')}
      draw={(ctx) => {
        let from = 0;
        const wedge = (bytes: number, color: string, on: boolean): void => {
          const to = from + (bytes / plan.bytes) * TURN;
          ctx.beginPath();
          ctx.moveTo(SIZE / 2, SIZE / 2);
          ctx.arc(SIZE / 2, SIZE / 2, radius + (on ? 6 : 0), from - TURN / 4, to - TURN / 4);
          ctx.closePath();
          ctx.fillStyle = color;
          ctx.fill();
          ctx.strokeStyle = css(colorToken('surfaceElevated'));
          ctx.lineWidth = 2;
          ctx.stroke();
          from = to;
        };
        const empty = (bytes: number): void => {
          if (bytes > 0) wedge(bytes, css(colorToken('textPrimary', 0.1)), false);
        };
        empty(plan.lead);
        plan.slices.forEach(({ key, bytes, gap, was }, index) => {
          wedge(
            bytes,
            css(colorToken(was?.inner ? 'textMuted' : hueAt(index), key === chosen ? 1 : 0.62)),
            key === chosen,
          );
          empty(gap);
        });
        for (const { angle } of borders) {
          const [x, y] = pointAt(angle, radius);
          ctx.beginPath();
          ctx.arc(x, y, 6.5, 0, TURN);
          ctx.fillStyle = css(colorToken('textPrimary'));
          ctx.fill();
          ctx.strokeStyle = css(colorToken('surfaceElevated'));
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      }}
      onHold={(x, y) => {
        const near = borders
          .map((border) => {
            const [bx, by] = pointAt(border.angle, radius);
            return { border, far: Math.hypot(x - bx, y - by) };
          })
          .filter(({ far }) => far < NEAR)
          .sort((a, b) => a.far - b.far)[0];
        const angle = angleAt(x, y);
        if (near) {
          held.current = { at: near.border.at, plan, from: angle, turned: 0 };
          return;
        }
        const place = (angle / TURN) * plan.bytes;
        const hit = plan.slices.find(({ start, bytes }) => place >= start && place < start + bytes);
        onChoose(hit?.key ?? null);
      }}
      onPull={pull}
      onLetGo={() => {
        held.current = null;
      }}
      onKeyDown={(event) => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (step === 0 || at < 0) return;
        event.preventDefault();
        event.stopPropagation();
        onChange(moveBorder(plan, at, step * plan.bytes * (event.shiftKey ? 0.05 : 0.01)));
      }}
    />
  );
}
