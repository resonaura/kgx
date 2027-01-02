/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { realpath } from 'node:fs/promises';
import { delimiter, isAbsolute, join } from 'node:path';
import type { ProcessStat, SystemMonitorBackend } from '@kgx/desktop/programs';
import { commandOf, type Program } from '@kgx/yuzu-registry';
import { findEntries, orNothing, type Env } from '@kgx/yuzu-registry/node';

type Known = Pick<Program, 'id' | 'name' | 'exec' | 'icon' | 'windowClass'>;

/** They only start others, so what they run is not of the program that names them. */
const STARTERS = new Set(
  'bash bun dash env flatpak gapplication node perl python python3 sh snap systemd-run xdg-open'.split(
    ' ',
  ),
);
const lower = (text: string): string => text.toLowerCase();
const baseOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** Which program of the desktop a process is of, and what its picture is called. */
export class Owners {
  private readonly names = new Map<string, Known>();

  constructor(
    programs: readonly Known[],
    /** The programs by the files that their commands start. */
    private readonly files: ReadonlyMap<string, Known> = new Map(),
  ) {
    for (const program of programs) {
      const { id, windowClass } = program;
      for (const name of [id, windowClass, id.split('.').at(-1)])
        if (name && !this.names.has(lower(name))) this.names.set(lower(name), program);
    }
  }

  byName(name: string): Known | undefined {
    return this.names.get(lower(name));
  }

  /** The system may know the program by its unit. If not, the file that runs tells it. */
  named(process: ProcessStat): ProcessStat {
    const { app, path, name, command } = process;
    const isShell =
      name === 'yuzuos-shell' ||
      (typeof command === 'string' &&
        (command.includes('apps/yuzuos/src/main.tsx') || command.includes('dist/yuzuos-shell')));
    if (isShell) {
      return { ...process, name: 'YuzuOS Shell', app: 'yuzuos-shell', windowed: true };
    }
    const program =
      (app === undefined ? undefined : this.byName(app)) ??
      (path === null ? undefined : this.files.get(path));
    if (!program || program.id === app) return process;
    return { ...process, app: program.id, windowed: true };
  }
}

/** Reads what is installed. */
export async function readOwners(env: Env): Promise<Owners> {
  const { programs } = await findEntries(env);
  const folders = (env.PATH ?? '').split(delimiter).filter(Boolean);
  const files = new Map<string, Known>();
  for (const program of programs) {
    const first = commandOf(program).find((word) => !/^\w+=/.test(word));
    if (first === undefined || STARTERS.has(baseOf(first))) continue;
    for (const path of isAbsolute(first) ? [first] : folders.map((folder) => join(folder, first))) {
      const file = await orNothing(realpath(path));
      if (file === undefined) continue;
      if (!STARTERS.has(baseOf(file)) && !files.has(file)) files.set(file, program);
      break;
    }
  }
  return new Owners(programs, files);
}

/** The same monitor, whose processes know their programs. */
export function withOwners(
  backend: SystemMonitorBackend,
  owners: () => Owners | undefined,
): SystemMonitorBackend {
  return {
    ...backend,
    watch: (everyMs, listener) =>
      backend.watch(everyMs, (reading) => {
        const known = owners();
        if (!known) listener(reading);
        else listener({ ...reading, processes: reading.processes.map((one) => known.named(one)) });
      }),
  };
}
