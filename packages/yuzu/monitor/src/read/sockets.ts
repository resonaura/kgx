/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ProcessStat } from '@kgx/desktop/programs';

const run = promisify(execFile);

export interface Moved {
  readonly sentBytes: number;
  readonly receivedBytes: number;
  readonly sentPackets: number;
  readonly receivedPackets: number;
}
const NONE: Moved = { sentBytes: 0, receivedBytes: 0, sentPackets: 0, receivedPackets: 0 };

export interface Flow extends Moved {
  /** The connection itself, for the next reading. */
  readonly key: string;
  readonly pids: readonly number[];
}

/** What `ss` tells of each connection: a line with its ends and owners, and one with its counts. */
export function flowsOf(text: string): readonly Flow[] {
  return text
    .split(/\n(?=\S)/)
    .map((entry): Flow => {
      const count = (name: string): number =>
        Number(new RegExp(`\\b${name}:(\\d+)`).exec(entry)?.[1] ?? 0);
      return {
        key: /\bsk:(\S+)/.exec(entry)?.[1] ?? '',
        pids: [...new Set([...entry.matchAll(/\bpid=(\d+)/g)].map(([, pid]) => Number(pid)))],
        sentBytes: count('bytes_sent') || count('bytes_acked'),
        receivedBytes: count('bytes_received'),
        sentPackets: count('segs_out'),
        receivedPackets: count('segs_in'),
      };
    })
    .filter(({ key, pids }) => key !== '' && pids.length > 0);
}

/**
 * What the connections of each process moved. The kernel counts for connections and not for
 * processes, so this adds up what it sees from the start of the monitor. It knows TCP only, and of
 * other people only what an administrator may see.
 */
export class Sockets {
  private flows = new Map<string, Flow>();
  private readonly sums = new Map<number, Moved>();
  private works = true;

  constructor(
    private readonly list = async (): Promise<string> =>
      (
        await run('ss', ['-H', '-t', '-i', '-p', '-n', '-e'], {
          env: { ...process.env, LC_ALL: 'C' },
          maxBuffer: 16 * 1024 * 1024,
          timeout: 5000,
        })
      ).stdout,
  ) {}

  async read(): Promise<void> {
    if (!this.works) return;
    let text: string;
    try {
      text = await this.list();
    } catch {
      // There is no `ss` here, and there will be none a second later.
      this.works = false;
      return;
    }
    const flows = new Map<string, Flow>();
    for (const flow of flowsOf(text)) {
      flows.set(flow.key, flow);
      const before = this.flows.get(flow.key) ?? NONE;
      const [pid] = flow.pids;
      if (pid === undefined) continue;
      const sum = this.sums.get(pid) ?? NONE;
      const more = (key: keyof Moved): number => sum[key] + Math.max(0, flow[key] - before[key]);
      this.sums.set(pid, {
        sentBytes: more('sentBytes'),
        receivedBytes: more('receivedBytes'),
        sentPackets: more('sentPackets'),
        receivedPackets: more('receivedPackets'),
      });
    }
    this.flows = flows;
  }

  /** The processes with what they moved. */
  tell(processes: readonly ProcessStat[], all: boolean): readonly ProcessStat[] {
    const pids = new Set(processes.map(({ pid }) => pid));
    for (const pid of this.sums.keys()) if (!pids.has(pid)) this.sums.delete(pid);
    if (!this.works) return processes;
    return processes.map((process) =>
      process.own || all ? { ...process, ...(this.sums.get(process.pid) ?? NONE) } : process,
    );
  }
}
