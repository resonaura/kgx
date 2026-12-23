/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  MINUTE,
  SAMPLE,
  Timers,
  clock,
  describe as inWords,
  leftOf,
  nextOrder,
  phaseOf,
  readOrder,
  type Timer,
} from '../src/timers.js';

const at = 1_800_000_000_000;
const tea: Timer = { id: 'tea', name: 'Tea', length: 4 * MINUTE, left: 4 * MINUTE };

describe('kitchen timers', () => {
  function kitchen() {
    const time = { now: at };
    const timers = new Timers([tea], () => time.now);
    return { time, timers, timer: () => timers.getSnapshot()[0] };
  }

  it('run, pause, go on and end by the clock and not by ticks', () => {
    const { time, timers, timer } = kitchen();
    timers.act({ id: 'tea', want: 'run' });
    time.now += 65_000;
    expect(inWords(timer(), time.now)).toBe('Running, 2:55');
    timers.act({ id: 'tea', want: 'pause' });
    time.now += 10 * MINUTE;
    expect(leftOf(timer(), time.now)).toBe(4 * MINUTE - 65_000);
    timers.act({ id: 'tea', want: 'run' });
    time.now += 3 * MINUTE;
    expect(phaseOf(timer(), time.now)).toBe('done');
    timers.act(nextOrder(timer(), time.now));
    expect(phaseOf(timer(), time.now)).toBe('ready');
  });

  it('change nothing for an order that comes twice, and tell nobody', () => {
    const { time, timers, timer } = kitchen();
    timers.act({ id: 'tea', want: 'run' });
    const heard = vi.fn();
    timers.subscribe(heard);
    const before = timer();
    time.now += 5000;
    timers.act({ id: 'tea', want: 'run' });
    timers.act({ id: 'gone', want: 'run' });
    expect(timer()).toBe(before);
    expect(heard).not.toHaveBeenCalled();
  });

  it('keep a length within its limits', () => {
    const { timers, timer } = kitchen();
    timers.act({ id: 'tea', want: 'length', length: 0 });
    expect(timer().length).toBe(MINUTE);
    timers.act({ id: 'tea', want: 'length', length: 1e9 });
    expect(clock(timer().length)).toBe('3:00:00');
  });

  it('take from a watch only what is an order', () => {
    expect(readOrder({ id: 'tea', want: 'run', left: 1 })).toEqual({ id: 'tea', want: 'run' });
    for (const wrong of [null, 'run', {}, { id: '', want: 'run' }, { id: 'tea', want: 'explode' }])
      expect(readOrder(wrong)).toBeUndefined();
    expect(readOrder({ id: 'tea', want: 'length', length: Number.NaN })).toBeUndefined();
  });
});

/** What the watches have to answer as well. `WRITE_VECTORS=1` writes the file again. */
it('hands the watches the same answers', () => {
  const running = { ...tea, endsAt: at + 175_000 };
  const cases: Timer[] = [
    ...SAMPLE,
    running,
    { ...tea, left: 61_000 },
    { ...tea, left: 500 },
    { ...tea, endsAt: at - 1 },
    { ...tea, length: 90 * MINUTE, left: 90 * MINUTE },
  ];
  const vectors = cases.map((timer) => ({
    now: at,
    timer,
    phase: phaseOf(timer, at),
    words: inWords(timer, at),
    next: nextOrder(timer, at),
  }));
  const file = fileURLToPath(new URL('../watch/vectors.json', import.meta.url));
  if (process.env.WRITE_VECTORS) writeFileSync(file, `${JSON.stringify(vectors, null, 2)}\n`);
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(vectors);
});
