/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { availableParallelism } from 'node:os';
import type { Reading } from '@kgx/desktop/programs';
import { ROOTS, type Roots } from './files.js';
import { readGpus } from './gpu.js';
import { Processes, readAwake } from './processes.js';
import { Sockets } from './sockets.js';
import { readCores, readDisk, readMemory, readNetwork, readPower } from './system.js';

export interface CollectorOptions {
  readonly roots?: Partial<Roots>;
  /** The person who looks. */
  readonly me?: number;
  readonly sockets?: Sockets;
}

/** Reads all of a system at one moment. */
export class Collector {
  readonly roots: Roots;
  private readonly me: number;
  private readonly processes: Processes;
  private readonly sockets: Sockets;
  private last = 0;

  constructor({ roots, me = process.getuid?.() ?? 0, sockets }: CollectorOptions = {}) {
    this.roots = { ...ROOTS, ...roots };
    this.me = me;
    this.processes = new Processes(this.roots, me);
    this.sockets = sockets ?? new Sockets();
  }

  async read(at = Date.now()): Promise<Reading> {
    await this.sockets.read();
    const { cores, started } = readCores(this.roots);
    const { processes, graphics } = this.processes.read({
      at,
      started,
      awake: readAwake(this.roots),
    });
    const ms = this.last > 0 ? at - this.last : 0;
    this.last = at;
    return {
      at,
      cores:
        cores.length > 0
          ? cores
          : Array.from({ length: availableParallelism() }, () => ({ user: 0, system: 0, idle: 0 })),
      memory: readMemory(this.roots),
      gpus: readGpus(this.roots, graphics, ms),
      disk: readDisk(this.roots),
      network: readNetwork(this.roots),
      power: readPower(this.roots),
      processes: this.sockets.tell(processes, this.me === 0),
    };
  }
}
