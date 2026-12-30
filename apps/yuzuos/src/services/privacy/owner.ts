/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { programIn } from '../../apps/turns.js';

/** A chain of processes is not longer than this. */
const DEEP = 12;

/**
 * The program that a process works for. A program may leave a camera or the sound to a tool such as
 * `ffmpeg`; the person knows only the program. The group that the shell started it in tells it, or
 * the bundle that one of its parents runs.
 */
export function programOf(
  pid: number,
  known: readonly { readonly id: string; readonly path?: string }[],
  proc = '/proc',
): string | undefined {
  const read = (process: number, file: string): string => {
    try {
      return readFileSync(join(proc, String(process), file), 'utf8');
    } catch {
      // It has ended, or it belongs to another person.
      return '';
    }
  };
  let process = pid;
  for (let step = 0; step < DEEP && process > 1; step += 1) {
    const started = programIn(read(process, 'cgroup'));
    if (started !== undefined) return started;
    const words = read(process, 'cmdline').split('\0');
    const bundle = known.find(({ path }) => path !== undefined && words.includes(path));
    if (bundle) return bundle.id;
    process = Number(/^PPid:\s+(\d+)$/m.exec(read(process, 'status'))?.[1] ?? 0);
  }
  return undefined;
}
