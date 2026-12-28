/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CpuTimes, MemoryStat, PowerStat, Traffic } from '@kgx/desktop/programs';
import { bytesIn, countIn, fieldsOf, linkOf, namesIn, textOf, type Roots } from './files.js';

/** The kernel tells times to programs in hundredths of a second on every machine. */
export const TICK_MS = 10;
const SECTOR = 512;

const wordsOf = (line: string): readonly string[] => line.trim().split(/\s+/);
const numberAt = (words: readonly string[], index: number): number => Number(words[index]) || 0;

/** The time of each core, and when the system started. */
export function readCores({ proc }: Roots): {
  readonly cores: readonly CpuTimes[];
  readonly started: number;
} {
  const cores: CpuTimes[] = [];
  let started = 0;
  for (const line of (textOf(`${proc}/stat`) ?? '').split('\n')) {
    const words = wordsOf(line);
    const [name = ''] = words;
    if (name === 'btime') started = numberAt(words, 1) * 1000;
    if (!/^cpu\d+$/.test(name)) continue;
    // user nice system idle iowait irq softirq steal
    const sum = (...at: readonly number[]): number =>
      at.reduce((all, index) => all + numberAt(words, index), 0) * TICK_MS;
    cores.push({ user: sum(1, 2), system: sum(3, 6, 7, 8), idle: sum(4, 5) });
  }
  return { cores, started };
}

/**
 * How much the system struggles for memory. The kernel tells for how much of the last ten seconds
 * something had to wait for it: a tenth of them is a warning, a fifth is critical.
 */
export function pressureFrom(psi: string | null, free: number): number {
  const waited = Number(/^some avg10=([\d.]+)/m.exec(psi ?? '')?.[1] ?? Number.NaN);
  // A memory that is nearly full shows a little, long before anything has to wait.
  const full = Math.min(1, Math.max(0, 1 - free)) ** 3;
  return Number.isFinite(waited) ? Math.max(full * 0.45, 1 - Math.exp(-waited / 14.4)) : full;
}

function compressedOf({ sys }: Roots, zswap: number): number | null {
  const pools = (namesIn(`${sys}/block`) ?? [])
    .filter((name) => name.startsWith('zram'))
    .map((name) => textOf(`${sys}/block/${name}/mm_stat`))
    .filter((text) => text !== null);
  if (pools.length === 0) return zswap > 0 ? zswap : null;
  return pools.reduce((all, text) => all + numberAt(wordsOf(text), 2), zswap);
}

export function readMemory(roots: Roots): MemoryStat {
  const fields = fieldsOf(textOf(`${roots.proc}/meminfo`) ?? '');
  const bytes = (name: string): number => bytesIn(fields, name);
  const total = bytes('MemTotal');
  const cached = Math.max(
    0,
    bytes('Buffers') + bytes('Cached') + bytes('SReclaimable') - bytes('Shmem'),
  );
  return {
    total,
    used: Math.max(0, total - bytes('MemFree') - cached),
    app: bytes('AnonPages') + bytes('Shmem'),
    wired: bytes('Unevictable') + bytes('SUnreclaim') + bytes('KernelStack') + bytes('PageTables'),
    compressed: compressedOf(roots, bytes('Zswap')),
    cached,
    swapUsed: Math.max(0, bytes('SwapTotal') - bytes('SwapFree')),
    pressure: pressureFrom(
      textOf(`${roots.proc}/pressure/memory`),
      total > 0 ? bytes('MemAvailable') / total : 1,
    ),
  };
}

/** Only whole disks: a partition counts again what its disk does, and so does what lies over it. */
export function readDisk({ proc, sys }: Roots): Traffic {
  const whole = new Set(
    (namesIn(`${sys}/block`) ?? []).filter((name) => !/^(loop|ram|zram|dm-|md)/.test(name)),
  );
  const sum = { inBytes: 0, outBytes: 0, inCount: 0, outCount: 0 };
  for (const line of (textOf(`${proc}/diskstats`) ?? '').split('\n')) {
    const words = wordsOf(line);
    if (!whole.has(words[2] ?? '')) continue;
    sum.inCount += numberAt(words, 3);
    sum.inBytes += numberAt(words, 5) * SECTOR;
    sum.outCount += numberAt(words, 7);
    sum.outBytes += numberAt(words, 9) * SECTOR;
  }
  return sum;
}

/** What goes through a tunnel or a bridge goes through a real card too, and counts once. */
export function readNetwork({ proc, sys }: Roots): Traffic {
  const cards = [...fieldsOf(textOf(`${proc}/net/dev`) ?? '')].filter(
    // The heads of the table have no colon.
    ([name]) => name !== 'lo',
  );
  const real = cards.filter(([name]) => linkOf(`${sys}/class/net/${name}/device`) !== null);
  const sum = { inBytes: 0, outBytes: 0, inCount: 0, outCount: 0 };
  for (const [, line] of real.length > 0 ? real : cards) {
    const words = wordsOf(line);
    sum.inBytes += numberAt(words, 0);
    sum.inCount += numberAt(words, 1);
    sum.outBytes += numberAt(words, 8);
    sum.outCount += numberAt(words, 9);
  }
  return sum;
}

const MICRO = 1_000_000;

export function readPower({ sys }: Roots): PowerStat {
  const folder = `${sys}/class/power_supply`;
  let plugged: boolean | null = null;
  let status = '';
  let [now, full, rate, charge, batteries] = [0, 0, 0, 0, 0];
  for (const name of namesIn(folder) ?? []) {
    const at = `${folder}/${name}`;
    // The battery of a mouse is not that of the computer.
    if (textOf(`${at}/scope`)?.trim() === 'Device') continue;
    if (textOf(`${at}/type`)?.trim() !== 'Battery') {
      const online = countIn(`${at}/online`);
      if (online !== null) plugged = plugged === true || online > 0;
      continue;
    }
    const capacity = countIn(`${at}/capacity`);
    if (capacity === null) continue;
    batteries += 1;
    charge += capacity;
    const one = textOf(`${at}/status`)?.trim() ?? '';
    if (status === '' || one === 'Charging' || one === 'Discharging') status = one;
    // Some batteries tell energy, the others charge, which their voltage makes energy of.
    const volts = (countIn(`${at}/voltage_now`) ?? 0) / MICRO;
    const energy = (kind: string): number =>
      (countIn(`${at}/energy_${kind}`) ?? (countIn(`${at}/charge_${kind}`) ?? 0) * volts) / MICRO;
    now += energy('now');
    full += energy('full');
    rate +=
      Math.abs(countIn(`${at}/power_now`) ?? (countIn(`${at}/current_now`) ?? 0) * volts) / MICRO;
  }
  const charging = status === 'Charging';
  const hours = charging ? (full - now) / rate : now / rate;
  const moves = charging || status === 'Discharging';
  return {
    source: batteries > 0 && !(plugged ?? status !== 'Discharging') ? 'battery' : 'ac',
    charge: batteries > 0 ? Math.round(charge / batteries) : null,
    charging,
    minutes: batteries > 0 && moves && rate > 0 && hours >= 0 ? Math.round(hours * 60) : null,
    watts: batteries > 0 && rate > 0 ? rate : null,
  };
}
