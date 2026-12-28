/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { TIME_LOCALE } from '../../src/locale/state.js';
import { nextSort, shownColumns } from '../../src/programs/monitor/model/columns.js';
import { Deriver, pressureOf, type Row } from '../../src/programs/monitor/model/derive.js';
import { Formats } from '../../src/programs/monitor/model/formats.js';
import { areaPath, linePath, runsOf, topOf } from '../../src/programs/monitor/model/graph.js';
import { FIRST_KEPT, openKept } from '../../src/programs/monitor/model/kept.js';
import { choose, NOBODY, shownRows, type RowsWish } from '../../src/programs/monitor/model/rows.js';
import type { ProcessStat, Reading } from '../../src/programs/monitor/model/types.js';

const NONE = { inBytes: 0, outBytes: 0, inCount: 0, outCount: 0 };
const process = (change: Partial<ProcessStat> & { pid: number }): ProcessStat => ({
  parent: 1,
  name: `p${change.pid}`,
  user: 'me',
  own: true,
  command: '/bin/p',
  path: '/bin/p',
  kind: 'x86_64',
  state: 'sleeping',
  responding: true,
  windowed: false,
  keepsAwake: false,
  throttled: false,
  started: 1,
  threads: 1,
  nice: 0,
  cpuMs: 0,
  gpuMs: null,
  wakeups: null,
  switches: null,
  minorFaults: 0,
  majorFaults: 0,
  memory: 0,
  resident: 0,
  virtual: 0,
  shared: 0,
  swap: 0,
  descriptors: null,
  readBytes: null,
  writtenBytes: null,
  readOps: null,
  writeOps: null,
  sentBytes: null,
  receivedBytes: null,
  sentPackets: null,
  receivedPackets: null,
  ...change,
});
const reading = (change: Partial<Reading>): Reading => ({
  at: 0,
  cores: [],
  memory: {
    total: 1,
    used: 0,
    app: 0,
    wired: 0,
    compressed: null,
    cached: 0,
    swapUsed: 0,
    pressure: 0,
  },
  gpus: [],
  disk: NONE,
  network: NONE,
  power: { source: 'ac', charge: null, charging: false, minutes: null, watts: null },
  processes: [],
  ...change,
});

describe('rates of two readings', () => {
  it('makes the share of a core, and what the whole machine does in a second', () => {
    const deriver = new Deriver();
    const first = deriver.next(
      reading({
        at: 1000,
        cores: [{ user: 0, system: 0, idle: 0 }],
        processes: [process({ pid: 7, cpuMs: 5000 })],
      }),
    );
    expect(first.rows[0]?.cpu).toBe(0);
    const { rows, moment } = deriver.next(
      reading({
        at: 3000,
        cores: [{ user: 500, system: 500, idle: 1000 }],
        disk: { inBytes: 4000, outBytes: 200, inCount: 8, outCount: 2 },
        processes: [process({ pid: 7, cpuMs: 8000 })],
      }),
    );
    expect(rows[0]?.cpu).toBe(150);
    expect(moment).toMatchObject({ user: 0.25, system: 0.25 });
    expect(moment.disk).toEqual({ inBytes: 2000, outBytes: 100, inCount: 4, outCount: 1 });
  });

  it('does not take a new process for the one that had its number', () => {
    const deriver = new Deriver();
    deriver.next(reading({ at: 0, processes: [process({ pid: 7, cpuMs: 10 })] }));
    const { rows } = deriver.next(
      reading({ at: 1000, processes: [process({ pid: 7, started: 2, cpuMs: 900 })] }),
    );
    expect(rows[0]?.cpu).toBe(0);
  });

  it('adds the energy up over the hours', () => {
    const deriver = new Deriver();
    const hour = 3_600_000;
    deriver.next(reading({ at: 0, processes: [process({ pid: 7 })] }));
    const { rows } = deriver.next(
      reading({ at: hour, processes: [process({ pid: 7, cpuMs: hour / 2 })] }),
    );
    expect(rows[0]).toMatchObject({ energy: 50, energyTotal: 50, energyAverage: 50 });
  });

  it('names the pressure by its colours', () => {
    expect([0.2, 0.5, 0.8].map(pressureOf)).toEqual(['normal', 'warning', 'critical']);
  });
});

describe('the lines of the table', () => {
  const rows: readonly Row[] = new Deriver().next(
    reading({
      processes: [
        process({ pid: 1, parent: 0, name: 'init', user: 'root', own: false }),
        process({ pid: 20, name: 'shell', memory: 5, windowed: true }),
        process({ pid: 30, parent: 20, name: 'notes', memory: 9, command: '/opt/notes --quick' }),
        process({ pid: 40, parent: 20, name: 'files', memory: 9 }),
      ],
    }),
  ).rows;
  const wish = (change: Partial<RowsWish>): RowsWish => ({
    scope: 'all',
    query: '',
    value: ({ memory }) => memory,
    down: true,
    closed: new Set(),
    ...change,
  });
  const pids = (change: Partial<RowsWish>) =>
    shownRows(rows, wish(change)).map(({ row, depth }) => [row.pid, depth]);

  it('sorts both ways, keeps equal ones in place and what is not known last', () => {
    expect(pids({}).map(([pid]) => pid)).toEqual([30, 40, 20, 1]);
    expect(pids({ down: false }).map(([pid]) => pid)).toEqual([1, 20, 30, 40]);
    const value = (row: Row) => (row.pid === 20 ? null : row.pid);
    expect(pids({ value }).at(-1)?.[0]).toBe(20);
    expect(pids({ value, down: false }).at(-1)?.[0]).toBe(20);
  });

  it('finds by name, number, user and command', () => {
    expect(pids({ query: 'root' })).toEqual([[1, 0]]);
    expect(pids({ query: '40' })).toEqual([[40, 0]]);
    expect(pids({ query: 'NOTES quick' })).toEqual([[30, 0]]);
    expect(pids({ scope: 'windowed' })).toEqual([[20, 0]]);
    expect(pids({ scope: 'mine' }).length).toBe(3);
  });

  it('makes a tree that folds, and shows what a found line hangs on', () => {
    expect(pids({ scope: 'tree' })).toEqual([
      [1, 0],
      [20, 1],
      [30, 2],
      [40, 2],
    ]);
    expect(pids({ scope: 'tree', closed: new Set([20]) })).toEqual([
      [1, 0],
      [20, 1],
    ]);
    expect(pids({ scope: 'tree', closed: new Set([20]), query: 'files' })).toEqual([
      [1, 0],
      [20, 1],
      [40, 2],
    ]);
  });

  it('chooses one, one more and a range', () => {
    const shown = shownRows(rows, wish({}));
    const one = choose(NOBODY, shown, 40, 'one');
    expect([...choose(one, shown, 1, 'range').pids]).toEqual([40, 20, 1]);
    const two = choose(one, shown, 1, 'toggle');
    expect([...two.pids]).toEqual([40, 1]);
    expect([...choose(two, shown, 40, 'toggle').pids]).toEqual([1]);
  });
});

describe('columns, numbers and graphs', () => {
  it('begins with the largest number and with the first name', () => {
    expect(nextSort('cpu', { column: 'cpu', down: true }, 'cpu').down).toBe(false);
    expect(nextSort('cpu', { column: 'cpu', down: true }, 'threads').down).toBe(true);
    expect(nextSort('cpu', { column: 'cpu', down: true }, 'user').down).toBe(false);
  });

  it('shows and hides columns of one tab', () => {
    const ids = shownColumns('cpu', { 'cpu.nice': true, 'cpu.kind': false, 'disk.pid': false });
    expect(ids.map(({ id }) => id)).toContain('nice');
    expect(ids.map(({ id }) => id)).toContain('pid');
    expect(ids.map(({ id }) => id)).not.toContain('kind');
  });

  it('writes sizes and times in the way of the person', () => {
    const formats = new Formats(TIME_LOCALE);
    expect(formats.time(3_723_450)).toBe('1:02:03.45');
    expect(formats.time(61_000)).toBe('1:01.00');
    expect(formats.number(null)).toBe('—');
    expect(formats.bytes(1_500_000_000)).toMatch(/1[.,]50/);
    expect(new Formats({ ...TIME_LOCALE, numberFormat: 'comma' }).number(1234.5, 1)).toBe(
      '1.234,5',
    );
  });

  it('draws from the right side, and joins runs of another colour', () => {
    const frame = { width: 100, height: 10, slots: 5 };
    expect(linePath([1], 1, frame)).toBe('');
    expect(linePath([0, 1], 1, frame)).toBe('M75 10L100 0');
    expect(areaPath([0, 1], 1, frame)).toBe('M75 10L100 0L100 10L75 10Z');
    expect(runsOf([1, 1, 5, 5], (value) => value > 3)).toEqual([
      { kind: false, from: 0, to: 2 },
      { kind: true, from: 2, to: 3 },
    ]);
    expect(topOf([30, 180], 10)).toBe(200);
  });
});

describe('what is kept', () => {
  it('leaves out what it cannot use, and the text of a newer version', () => {
    const load = (value: unknown) =>
      openKept({ load: () => JSON.stringify(value), save: () => undefined });
    const kept = load({
      version: 1,
      tab: 'disk',
      period: 3,
      sorts: { disk: { column: 'gone', down: true }, cpu: { column: 'pid', down: false } },
      widths: { 'cpu.pid': 90, 'cpu.user': 9000 },
    });
    expect(kept.state()).toMatchObject({ tab: 'disk', period: 2000, widths: { 'cpu.pid': 90 } });
    expect(kept.state().sorts.disk).toEqual(FIRST_KEPT.sorts.disk);
    expect(kept.state().sorts.cpu).toEqual({ column: 'pid', down: false });
    expect(load({ version: 2 }).problem.state()).not.toBeNull();
  });
});
