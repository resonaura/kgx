/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import type { WebAnswer, WebRequest } from '@kgx/desktop/programs';

const MOST = 32 * 1024 * 1024;

/**
 * The script runs in a room of its own of a process that may neither read files nor start others.
 * What it is given and what it gives are texts, so nothing of the process comes in with them.
 */
const RUNNER = `
const parts = [];
process.stdin.on('data', (part) => parts.push(part));
process.stdin.on('end', async () => {
  const { code, input } = JSON.parse(Buffer.concat(parts).toString());
  const vm = require('node:vm');
  const room = vm.createContext(Object.create(null));
  try {
    const source = '(async (input) => {' + code + '\\n})(' + (input === '' ? 'undefined' : 'JSON.parse(' + JSON.stringify(input) + ')') + ').then((made) => JSON.stringify(made === undefined ? null : made))';
    const made = await vm.runInContext(source, room);
    process.stdout.write(String(made ?? 'null'));
  } catch (error) {
    process.stderr.write(String((error && error.message) || error));
    process.exitCode = 1;
  }
});`;

interface Start {
  readonly input: string;
  readonly signal: AbortSignal;
  readonly env: Readonly<Record<string, string>>;
  readonly cwd: string;
}

/** Runs a process to its end. When it is stopped, all that it has started stops with it. */
export function runText(
  command: string,
  args: readonly string[],
  { input, signal, env, cwd }: Start,
): Promise<string> {
  return new Promise((done, failed) => {
    signal.throwIfAborted();
    const child = spawn(command, [...args], { cwd, env, detached: true, stdio: 'pipe' });
    const parts: Buffer[] = [];
    let size = 0;
    let said = '';
    let large = false;
    const end = (): void => {
      if (child.pid === undefined) return;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // It has ended in this very moment.
      }
    };
    signal.addEventListener('abort', end, { once: true });
    child.stdout.on('data', (part: Buffer) => {
      size += part.length;
      if (size <= MOST) parts.push(part);
      else if (!large) {
        large = true;
        end();
      }
    });
    child.stderr.on('data', (part: Buffer) => (said = (said + part.toString()).slice(-4000)));
    // It may end without reading what it is given.
    child.stdin.on('error', () => undefined);
    child.once('error', (error) => {
      signal.removeEventListener('abort', end);
      failed(error);
    });
    child.once('close', (code) => {
      signal.removeEventListener('abort', end);
      if (signal.aborted) failed(signal.reason);
      else if (large) failed(new Error('The answer is too large.'));
      else if (code === 0) done(Buffer.concat(parts).toString());
      else failed(new Error(said.trim() || `The script ended with ${code}.`));
    });
    child.stdin.end(input);
  });
}

/** Runs JavaScript with the Node of this computer, which gets nothing of the person. */
export const scriptsWith =
  (node: string) =>
  (code: string, input: string, signal: AbortSignal): Promise<string> =>
    runText(node, ['--permission', '--max-old-space-size=256', '-e', RUNNER], {
      input: JSON.stringify({ code, input }),
      signal,
      env: {},
      cwd: '/',
    });

/** What the person writes for a shell is done as they would do it in a terminal. */
export const commandsIn =
  (home: string, env: Readonly<Record<string, string | undefined>>) =>
  async (line: string, input: string, signal: AbortSignal): Promise<string> => {
    const own = Object.fromEntries(
      Object.entries(env).flatMap(([name, value]) =>
        // What the shell tells its programs is not for others.
        value === undefined || name.startsWith('YUZU_') ? [] : [[name, value]],
      ),
    );
    const text = await runText('/bin/sh', ['-c', line], { input, signal, env: own, cwd: home });
    return text.replace(/\n$/, '');
  };

/** Asks a server, without anything that would tell it who the person is. */
export async function fetchHere(
  { url, method, headers, body }: WebRequest,
  signal: AbortSignal,
): Promise<WebAnswer> {
  const answer = await fetch(url, {
    method,
    headers: { ...headers },
    signal,
    ...(body === undefined ? {} : { body }),
  });
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of answer.body ?? []) {
    size += part.length;
    if (size > MOST) throw new Error('The answer is too large.');
    parts.push(part);
  }
  return {
    status: answer.status,
    mime: (answer.headers.get('content-type') ?? '').split(';')[0]?.trim() ?? '',
    bytes: new Uint8Array(Buffer.concat(parts)),
  };
}
