/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { useTranslation } from '../../../locale/i18n.js';
import { clockOf } from '../library/view.js';
import { BARS, type Tape } from '../sound/tape.js';
import type { Selection, VoiceSession } from '../session.js';
import { Drawing, useInks, useLook, usePlace, type Draw, type Inks } from './drawing.js';

/** How wide a second is. Two bars of the tape make one of the drawing. */
const SECOND = 100;
const STRIDE = 4;
const PER = (BARS * STRIDE) / SECOND;
const BAR = 2.4;
const RULER = 24;
/** So near the pointer takes a handle. */
const NEAR = 9;

const highest = (tape: Tape, from: number, to: number): number => {
  let most = 0;
  for (let at = from; at < to; at += 1) most = Math.max(most, tape.bar(at));
  return most;
};
/** Speech is seen well although it is far from the loudest there is. */
const heightOf = (level: number, room: number): number => Math.max(2.4, level ** 0.7 * room);

function round(
  ctx: CanvasRenderingContext2D,
  x: number,
  middle: number,
  width: number,
  high: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, middle - high / 2, width, high, width / 2);
  ctx.fill();
}

/** Two yellow posts around what is chosen, held together above and below. */
function frame(
  ctx: CanvasRenderingContext2D,
  inks: Inks,
  left: number,
  right: number,
  top: number,
  bottom: number,
): void {
  ctx.fillStyle = inks.yellowSoft;
  ctx.fillRect(left, top, right - left, bottom - top);
  ctx.fillStyle = inks.yellow;
  ctx.fillRect(left, top, right - left, 2);
  ctx.fillRect(left, bottom - 2, right - left, 2);
  for (const [x, side] of [
    [left, -1],
    [right, 1],
  ] as const) {
    ctx.beginPath();
    ctx.roundRect(side < 0 ? x - 8 : x, top, 8, bottom - top, 3.5);
    ctx.fill();
    ctx.save();
    ctx.fillStyle = inks.ground;
    ctx.fillRect(x + side * 4 - 0.75, (top + bottom) / 2 - 7, 1.5, 14);
    ctx.restore();
  }
}

type Held = 'line' | 'from' | 'to' | null;

/** Moves an end of what is chosen, and lets the ends change places. */
function moved(
  selection: Selection,
  end: 'from' | 'to',
  to: number,
): readonly [Selection, 'from' | 'to'] {
  const other = end === 'from' ? selection.to : selection.from;
  return to < other ? [{ from: to, to: other }, 'from'] : [{ from: other, to }, 'to'];
}

export const keysOf =
  (session: VoiceSession) =>
  (event: HostKeyEvent): void => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (by === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    session.skip(by * (event.shiftKey ? 0.1 : 1));
  };

/** The wave that runs under the red line. It is pulled like a tape. */
export function Wave({
  session,
  width,
  height,
}: {
  readonly session: VoiceSession;
  readonly width: number;
  readonly height: number;
}): React.ReactElement {
  const t = useTranslation();
  const inks = useInks();
  const { tape, taking, playing, selection, editing } = useLook(session);
  const place = usePlace(session);
  const held = React.useRef<{ what: Held; readonly x: number; readonly at: number; goes: boolean }>(
    {
      what: null,
      x: 0,
      at: 0,
      goes: false,
    },
  );
  const middle = width / 2;

  const draw: Draw = (ctx, wide, high) => {
    const at = session.at();
    const top = 10;
    const bottom = high - RULER;
    const center = (top + bottom) / 2;
    const room = bottom - top - 18;
    const xOf = (seconds: number): number => middle + (seconds - at) * SECOND;

    // Marks of the seconds below.
    ctx.font = '500 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    for (let mark = Math.max(0, Math.floor((at - middle / SECOND) * 4)); ; mark += 1) {
      const x = xOf(mark / 4);
      if (x > wide + 30) break;
      const whole = mark % 4 === 0;
      ctx.fillStyle = whole ? inks.faint : inks.fainter;
      ctx.fillRect(x - 0.5, bottom, 1, whole ? 7 : 4);
      if (whole) ctx.fillText(clockOf(mark / 4, false), x, high - 4);
    }
    ctx.fillStyle = inks.fainter;
    ctx.fillRect(Math.max(0, xOf(0)), center - 0.5, wide, 1);

    if (tape) {
      if (selection) frame(ctx, inks, xOf(selection.from), xOf(selection.to), top, bottom);
      const first = Math.max(0, Math.floor((at - middle / SECOND) * (SECOND / STRIDE)));
      const last = Math.min(
        Math.ceil(tape.barCount / PER),
        Math.ceil((at + middle / SECOND) * (SECOND / STRIDE)) + 1,
      );
      for (let bar = first; bar < last; bar += 1) {
        const x = xOf((bar * STRIDE) / SECOND);
        const level = highest(tape, bar * PER, (bar + 1) * PER);
        ctx.fillStyle = taking !== 'no' ? inks.red : x < middle ? inks.text : inks.faint;
        round(ctx, x, center, BAR, heightOf(level, room));
      }
    }

    // The red line, with a knob at each end.
    ctx.fillStyle = inks.red;
    ctx.fillRect(middle - 0.75, top - 4, 1.5, bottom - top + 6);
    for (const y of [top - 4, bottom + 2]) {
      ctx.beginPath();
      ctx.arc(middle, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const secondsAt = (x: number): number => session.at() + (x - middle) / SECOND;
  return (
    <Drawing
      width={width}
      height={height}
      label={t('Track Position')}
      draw={draw}
      moves={playing || taking === 'yes'}
      value={place}
      most={tape?.seconds ?? 0}
      words={clockOf(place)}
      onKeyDown={keysOf(session)}
      onHold={(x, _, event) => {
        const near = (edge: number): boolean => Math.abs((edge - secondsAt(x)) * SECOND) < NEAR;
        const what: Held =
          selection && near(selection.to)
            ? 'to'
            : selection && near(selection.from)
              ? 'from'
              : 'line';
        held.current = { what, x, at: session.at(), goes: playing };
        if (taking === 'yes') return void (held.current.what = null);
        if (what !== 'line') return;
        if (editing && event.shiftKey === true) {
          const from = secondsAt(x);
          session.select({ from, to: from });
          held.current.what = 'to';
        } else session.deck.stop();
      }}
      onPull={(x) => {
        const { what, x: from, at } = held.current;
        if (what === 'line') session.seek(Math.max(0, at - (x - from) / SECOND));
        else if (what) {
          const { selection: now } = session.view.state();
          if (!now) return;
          const [next, end] = moved(now, what, Math.max(0, secondsAt(x)));
          held.current.what = end;
          session.select(next);
        }
      }}
      onLetGo={() => {
        if (held.current.what === 'line' && held.current.goes) void session.play();
        held.current.what = null;
      }}
      style={{ cursor: 'grab' }}
    />
  );
}

/** All of the recording at once. */
export function Overview({
  session,
  width,
  height = 44,
}: {
  readonly session: VoiceSession;
  readonly width: number;
  readonly height?: number;
}): React.ReactElement {
  const t = useTranslation();
  const inks = useInks();
  const { tape, taking, playing, selection } = useLook(session);
  const place = usePlace(session);
  const held = React.useRef<Held>(null);
  const goes = React.useRef(false);
  const long = (): number => Math.max(0.001, tape?.seconds ?? 0);
  /** Room for the handles at both ends. */
  const pad = 10;
  const inner = Math.max(1, width - pad * 2);

  const draw: Draw = (ctx, _, high) => {
    if (!tape || tape.length === 0) return;
    const xOf = (seconds: number): number => pad + (seconds / long()) * inner;
    if (selection) frame(ctx, inks, xOf(selection.from), xOf(selection.to), 1, high - 1);
    const count = Math.floor(inner / 3);
    const each = tape.barCount / count;
    const line = xOf(session.at());
    for (let bar = 0; bar < count; bar += 1) {
      const from = Math.floor(bar * each);
      const level = highest(tape, from, Math.max(from + 1, Math.floor((bar + 1) * each)));
      const x = pad + bar * 3;
      ctx.fillStyle = taking !== 'no' ? inks.redSoft : x < line ? inks.text : inks.faint;
      round(ctx, x, high / 2, 1.8, heightOf(level, high - 14));
    }
    ctx.fillStyle = inks.red;
    ctx.fillRect(line - 0.75, 2, 1.5, high - 4);
  };
  const secondsAt = (x: number): number => Math.max(0, Math.min(1, (x - pad) / inner)) * long();
  return (
    <Drawing
      width={width}
      height={height}
      label={t('Overview')}
      draw={draw}
      moves={playing || taking === 'yes'}
      value={place}
      most={tape?.seconds ?? 0}
      words={clockOf(place)}
      onKeyDown={keysOf(session)}
      onHold={(x) => {
        const near = (edge: number): boolean =>
          Math.abs(pad + (edge / long()) * inner - x) < NEAR + 3;
        held.current =
          taking === 'yes'
            ? null
            : selection && near(selection.to)
              ? 'to'
              : selection && near(selection.from)
                ? 'from'
                : 'line';
        goes.current = playing;
        if (held.current !== 'line') return;
        session.deck.stop();
        session.seek(secondsAt(x));
      }}
      onPull={(x) => {
        const { current: what } = held;
        if (what === 'line') session.seek(secondsAt(x));
        else if (what) {
          const { selection: now } = session.view.state();
          if (!now) return;
          const [next, end] = moved(now, what, secondsAt(x));
          held.current = end;
          session.select(next);
        }
      }}
      onLetGo={() => {
        if (held.current === 'line' && goes.current) void session.play();
        held.current = null;
      }}
      style={{ cursor: 'pointer' }}
    />
  );
}
