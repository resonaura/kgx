/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CpuTimes, ProcessStat, Reading, Traffic } from './types.js';

/** A process with what it did since the last reading. */
export interface Row extends ProcessStat {
  /** Of one core, so several of them give more than 100. */
  readonly cpu: number | null;
  readonly gpu: number | null;
  /** In a second. */
  readonly wakes: number | null;
  readonly energy: number | null;
  readonly energyAverage: number | null;
  /** All of its impact in the hours the monitor has seen, at most twelve. */
  readonly energyTotal: number | null;
}

/** One moment of the graphs. Parts go from 0 to 1, the rest is in a second. */
export interface Moment {
  readonly at: number;
  readonly user: number;
  readonly system: number;
  readonly cores: readonly { readonly user: number; readonly system: number }[];
  readonly pressure: number;
  readonly energy: number;
  readonly gpus: readonly number[];
  readonly disk: Traffic;
  readonly network: Traffic;
}

export interface Derived {
  readonly reading: Reading;
  readonly rows: readonly Row[];
  readonly moment: Moment;
}

/** What is known of the energy of a process over time. */
interface Spent {
  readonly started: number;
  readonly since: number;
  total: number;
}

const HOUR = 3_600_000;
const LONGEST = 12 * HOUR;
const positive = (value: number): number => (Number.isFinite(value) && value > 0 ? value : 0);
const part = (value: number): number => Math.min(1, positive(value));

const zero = (all: Traffic): Traffic => {
  const each = (value: number | null) => (value === null ? null : 0);
  return {
    inBytes: each(all.inBytes),
    outBytes: each(all.outBytes),
    inCount: each(all.inCount),
    outCount: each(all.outCount),
  };
};

function rateOf(before: Traffic, after: Traffic, seconds: number): Traffic {
  const each = (key: keyof Traffic): number | null => {
    const [first, last] = [before[key], after[key]];
    return first === null || last === null ? null : positive((last - first) / seconds);
  };
  return {
    inBytes: each('inBytes'),
    outBytes: each('outBytes'),
    inCount: each('inCount'),
    outCount: each('outCount'),
  };
}

function loadOf(before: CpuTimes | undefined, after: CpuTimes) {
  if (!before) return { user: 0, system: 0 };
  const user = positive(after.user - before.user);
  const system = positive(after.system - before.system);
  const all = user + system + positive(after.idle - before.idle);
  return all === 0
    ? { user: 0, system: 0 }
    : { user: part(user / all), system: part(system / all) };
}

/**
 * How much a process does to the battery. It has no unit: a whole core for a second is 100, the
 * graphics cost less than that for the same time, and each time it wakes a core costs a little.
 */
export function impactOf(
  cpu: number,
  gpu: number | null,
  wakes: number | null,
  bytes: number,
): number {
  return cpu + (gpu ?? 0) * 0.6 + (wakes ?? 0) * 0.02 + (bytes / 1_000_000) * 0.15;
}

const since = (before: number | null | undefined, after: number | null): number | null =>
  after === null || before === null || before === undefined ? null : positive(after - before);

/** Makes rates of one reading after the other. */
export class Deriver {
  private before: Reading | null = null;
  private known: ReadonlyMap<number, ProcessStat> = new Map();
  private readonly spent = new Map<number, Spent>();

  next(reading: Reading): Derived {
    const { before } = this;
    const ms = before ? Math.max(1, reading.at - before.at) : 0;
    const seconds = ms / 1000;
    const rows = reading.processes.map((process) => this.row(process, reading.at, ms));
    this.before = reading;
    this.known = new Map(reading.processes.map((process) => [process.pid, process]));
    for (const pid of this.spent.keys()) if (!this.known.has(pid)) this.spent.delete(pid);

    const cores = reading.cores.map((core, index) => loadOf(before?.cores[index], core));
    const count = Math.max(1, cores.length);
    return {
      reading,
      rows,
      moment: {
        at: reading.at,
        user: cores.reduce((sum, core) => sum + core.user, 0) / count,
        system: cores.reduce((sum, core) => sum + core.system, 0) / count,
        cores,
        pressure: part(reading.memory.pressure),
        energy: rows.reduce((sum, row) => sum + (row.energy ?? 0), 0),
        gpus: reading.gpus.map(({ busy }) => part(busy)),
        disk: before ? rateOf(before.disk, reading.disk, seconds) : zero(reading.disk),
        network: before ? rateOf(before.network, reading.network, seconds) : zero(reading.network),
      },
    };
  }

  private row(process: ProcessStat, at: number, ms: number): Row {
    const last = this.known.get(process.pid);
    // The system gives the number of a process that ended to another one.
    const same = last?.started === process.started ? last : undefined;
    const during = same && ms > 0 ? ms : null;
    const cpuMs = since(same?.cpuMs, process.cpuMs);
    const cpu = process.cpuMs === null ? null : during ? ((cpuMs ?? 0) / during) * 100 : 0;
    const gpuMs = since(same?.gpuMs, process.gpuMs);
    const gpu = process.gpuMs === null ? null : during ? ((gpuMs ?? 0) / during) * 100 : 0;
    const woken = since(same?.wakeups, process.wakeups);
    const wakes = process.wakeups === null ? null : during ? ((woken ?? 0) * 1000) / during : 0;
    const moved =
      (since(same?.readBytes, process.readBytes) ?? 0) +
      (since(same?.writtenBytes, process.writtenBytes) ?? 0);
    // Without its time on the processor nothing is known of what it costs.
    if (cpu === null) {
      const none = { energy: null, energyAverage: null, energyTotal: null };
      return { ...process, cpu, gpu, wakes, ...none };
    }
    const energy = impactOf(cpu, gpu, wakes, during ? (moved * 1000) / during : 0);

    let spent = this.spent.get(process.pid);
    if (spent?.started !== process.started) {
      spent = { started: process.started, since: at, total: 0 };
      this.spent.set(process.pid, spent);
    }
    spent.total += (energy * (during ?? 0)) / HOUR;
    const seen = Math.max(at - spent.since, during ?? 0);
    // Past twelve hours the oldest part goes away as fast as the new one comes.
    if (seen > LONGEST) spent.total -= (spent.total * (during ?? 0)) / LONGEST;
    const hours = Math.min(seen, LONGEST) / HOUR;
    return {
      ...process,
      cpu,
      gpu,
      wakes,
      energy,
      energyAverage: hours > 0 ? spent.total / hours : energy,
      energyTotal: spent.total,
    };
  }
}

/** The newest moments, the oldest first. */
export const withMoment = (
  moments: readonly Moment[],
  moment: Moment,
  most: number,
): readonly Moment[] => [...moments.slice(Math.max(0, moments.length + 1 - most)), moment];

export type Pressure = 'normal' | 'warning' | 'critical';

/** The colour of the pressure of the memory: green, yellow and red. */
export const pressureOf = (value: number): Pressure =>
  value >= 0.75 ? 'critical' : value >= 0.5 ? 'warning' : 'normal';
