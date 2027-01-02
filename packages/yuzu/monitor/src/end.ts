/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import type { EndResult } from '@kgx/desktop/programs';

const signalOf = (force: boolean) => (force ? 'SIGKILL' : 'SIGTERM');

/** Not a group of processes, not all of them, and not the first one. */
const mayEnd = (pid: number): boolean => Number.isSafeInteger(pid) && pid > 1;

export function endProcess(
  pid: number,
  force: boolean,
  kill: (pid: number, signal: string) => unknown = process.kill.bind(process),
): EndResult {
  if (!mayEnd(pid)) return 'denied';
  try {
    kill(pid, signalOf(force));
    return 'done';
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined;
    if (code === 'ESRCH') return 'gone';
    if (code === 'EPERM') return 'denied';
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(pid), ...(force ? ['/F'] : [])], {
        stdio: 'ignore',
        windowsHide: true,
      });
      return 'done';
    }
    throw error;
  }
}

/** What `sudo` and `kill` say, in the words of no language. */
export function adminAnswer(code: number | null, said: string): EndResult | 'wrong' {
  if (code === 0) return 'done';
  if (/no such process/i.test(said)) return 'gone';
  if (/incorrect password|try again|no password was provided/i.test(said)) return 'wrong';
  return 'denied';
}

/**
 * Ends a process of somebody else by `sudo`. The password goes in by the input, so that no list of
 * processes shows it, and `-k` keeps it from being remembered for the next one.
 */
export function endAsAdmin(
  pid: number,
  force: boolean,
  password: string,
  command = 'sudo',
): Promise<EndResult | 'wrong'> {
  if (!mayEnd(pid)) return Promise.resolve('denied');
  return new Promise((done) => {
    const signal = signalOf(force).slice(3);
    const child = spawn(
      command,
      ['-S', '-k', '-p', '', '--', 'kill', '-s', signal, '--', String(pid)],
      { stdio: ['pipe', 'ignore', 'pipe'], env: { ...process.env, LC_ALL: 'C' } },
    );
    let said = '';
    child.stderr.setEncoding('utf8').on('data', (part: string) => (said += part));
    child.once('error', () => done('denied'));
    child.once('close', (code) => done(adminAnswer(code, said)));
    // It may have ended before it read anything; `close` tells of that.
    child.stdin.on('error', () => undefined);
    child.stdin.end(`${password.split('\n', 1)[0] ?? ''}\n`);
  });
}
