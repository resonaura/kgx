/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Derived, Row } from './derive.js';

const MOST = 15;
const mega = (bytes: number | null): string =>
  bytes === null ? 'unknown' : `${(bytes / 1_000_000).toFixed(1)} MB`;
const share = (part: number): string => `${(part * 100).toFixed(1)}%`;

function table(rows: readonly Row[], by: (row: Row) => number | null, text: (row: Row) => string) {
  return [...rows]
    .sort((a, b) => (by(b) ?? -1) - (by(a) ?? -1))
    .slice(0, MOST)
    .map((row) => `${String(row.pid).padStart(8)}  ${text(row).padStart(12)}  ${row.name}`);
}

/** Plain English and plain numbers, for those who are sent it. The commands stay out of it. */
export function diagnosticsOf({ reading, rows, moment }: Derived): string {
  const { memory, power } = reading;
  return [
    `Time: ${new Date(reading.at).toISOString()}`,
    `Processes: ${rows.length}, threads: ${rows.reduce((sum, row) => sum + (row.threads ?? 0), 0)}`,
    reading.page
      ? `Page: main thread ${share(moment.user)}, computer with ${reading.page.cores} cores, load ${reading.page.load ?? 'unknown'}`
      : `CPU: ${reading.cores.length} cores, user ${share(moment.user)}, system ${share(moment.system)}`,
    `Memory: ${mega(memory.used)} of ${mega(memory.total)} used, pressure ${share(memory.pressure)}, swap ${mega(memory.swapUsed)}`,
    ...reading.gpus.map((gpu) => `GPU: ${gpu.name}, busy ${share(gpu.busy)}`),
    `Disk: read ${mega(moment.disk.inBytes)}/s, written ${mega(moment.disk.outBytes)}/s`,
    `Network: received ${mega(moment.network.inBytes)}/s, sent ${mega(moment.network.outBytes)}/s`,
    `Power: ${power.source ?? 'unknown'}${power.charge === null ? '' : `, ${power.charge.toFixed(0)}%`}`,
    '',
    'By CPU',
    ...table(
      rows,
      (row) => row.cpu,
      (row) => (row.cpu === null ? 'unknown' : `${row.cpu.toFixed(1)}%`),
    ),
    '',
    'By memory',
    ...table(
      rows,
      (row) => row.memory,
      (row) => mega(row.memory),
    ),
  ].join('\n');
}
