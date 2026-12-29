/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn as spawnReal, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { access, constants } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import type { Env } from '@kgx/yuzu-registry/node';

export type Spawn = (command: string, args: readonly string[]) => ChildProcessWithoutNullStreams;
export const spawn: Spawn = (command, args) => spawnReal(command, [...args]);

/** Where a program of the computer is, by its name; null where there is none. */
export async function commandOf(name: string, env: Env): Promise<string | null> {
  for (const folder of (env.PATH ?? '').split(delimiter)) {
    if (folder === '') continue;
    const path = join(folder, name);
    const there = await access(path, constants.X_OK).then(
      () => true,
      () => false,
    );
    if (there) return path;
  }
  return null;
}

/** What a program that failed said last. */
export const lastLine = (said: string): string => said.trim().split('\n').at(-1) ?? '';

/** Runs a program to its end, gives it what it reads, and gives back what it writes. */
export function run(
  command: string,
  args: readonly string[],
  {
    input,
    signal,
    start = spawn,
  }: {
    readonly input?: Uint8Array;
    readonly signal?: AbortSignal;
    readonly start?: Spawn;
  } = {},
): Promise<Buffer> {
  return new Promise((done, failed) => {
    signal?.throwIfAborted();
    const child = start(command, args);
    const parts: Buffer[] = [];
    let said = '';
    const end = (): void => void child.kill();
    signal?.addEventListener('abort', end, { once: true });
    child.stdout.on('data', (part: Buffer) => parts.push(part));
    child.stderr.on('data', (part: Buffer) => (said = (said + part.toString()).slice(-4000)));
    // It may stop reading before the end; what it said of that comes with its code.
    child.stdin.on('error', () => undefined);
    child.once('error', failed);
    child.once('close', (code) => {
      signal?.removeEventListener('abort', end);
      if (signal?.aborted) failed(new Error('Stopped.'));
      else if (code === 0) done(Buffer.concat(parts));
      else failed(new Error(lastLine(said) || `${command} ended with ${code}.`));
    });
    child.stdin.end(input);
  });
}
