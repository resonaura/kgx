/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { readFile, readlink } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { promisify } from 'node:util';
import type { Pty, PtyEnd, PtyOptions } from '@kgx/desktop/programs';
import type { Env } from '@kgx/yuzu-registry/node';

/** The part of the runtime that opens a pseudoterminal. Node has none of its own. */
interface BunTerminal {
  write(data: string): number;
  resize(cols: number, rows: number): void;
  close(): void;
}
interface BunProcess {
  readonly pid: number;
  readonly exited: Promise<number>;
  readonly signalCode: string | null;
  readonly terminal?: BunTerminal;
  kill(signal: string): void;
}
interface Runtime {
  spawn(
    command: readonly string[],
    options: {
      readonly cwd: string;
      readonly env: Env;
      readonly terminal: {
        readonly cols: number;
        readonly rows: number;
        readonly data: (terminal: BunTerminal, data: Uint8Array) => void;
        readonly exit: () => void;
      };
    },
  ): BunProcess;
}

const isRuntime = (value: unknown): value is Runtime =>
  typeof value === 'object' &&
  value !== null &&
  'spawn' in value &&
  typeof value.spawn === 'function' &&
  'Terminal' in value;

/** What the last words of a program may take after it has ended. */
const REST_MS = 150;
/** Those of the terminal that the shell itself was started from do not count for its programs. */
const FOREIGN = ['COLUMNS', 'LINES', 'TERMCAP', 'WINDOWID', 'VTE_VERSION', 'TERM_SESSION_ID'];
const run = promisify(execFile);

export interface ShellOptions {
  readonly env: Env;
  readonly home: string;
}

/** The shell in the list of the people of this computer. Null where the list does not have them. */
export function listedShell(list: string, uid: number): string | null {
  const line = list.split('\n').find((one) => one.split(':')[2] === String(uid));
  return line?.split(':')[6]?.trim() || null;
}

/** A session that nobody signed in to by hand may have no `SHELL`. */
function shellOf(env: Env): string {
  const { shell, uid } = userInfo();
  const listed = (): string | null => {
    try {
      return listedShell(readFileSync('/etc/passwd', 'utf8'), uid);
    } catch {
      // Not every system has such a list.
      return null;
    }
  };
  // The runtime says `unknown` for one that it does not know.
  const found = [env.SHELL, shell].find((one) => one?.startsWith('/') === true) ?? listed();
  return found ?? '/bin/sh';
}

export function programEnvironment(env: Env): Env {
  const kept = Object.entries(env).filter(([name]) => !FOREIGN.includes(name));
  return {
    ...Object.fromEntries(kept),
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    TERM_PROGRAM: 'yuzuos-terminal',
  };
}

const isFolder = (path: string): boolean =>
  statSync(path, { throwIfNoEntry: false })?.isDirectory() === true;

/** The group of processes that has the keyboard of a terminal, by a process in it. */
async function foreground(pid: number): Promise<number | null> {
  if (process.platform === 'linux') {
    const stat = await readFile(`/proc/${pid}/stat`, 'utf8');
    // The name in brackets may have spaces and brackets of its own.
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    return Number(fields[5]);
  }
  const { stdout } = await run('ps', ['-o', 'tpgid=', '-p', String(pid)]);
  return Number(stdout.trim());
}

async function nameOf(pid: number): Promise<string> {
  if (process.platform === 'linux') return (await readFile(`/proc/${pid}/comm`, 'utf8')).trim();
  const { stdout } = await run('ps', ['-o', 'comm=', '-p', String(pid)]);
  const name = stdout.trim();
  return name.slice(name.lastIndexOf('/') + 1);
}

/** Starts the shell of the person, or a command, behind a pseudoterminal of its own. */
export function openPty(options: PtyOptions, { env, home }: ShellOptions): Pty {
  const runtime: unknown = Reflect.get(globalThis, 'Bun');
  const failed = (error: Error): Pty => ({
    write: () => undefined,
    resize: () => undefined,
    end: () => undefined,
    done: Promise.reject(error),
  });
  if (!isRuntime(runtime)) return failed(new Error('This runtime opens no terminals.'));
  const { cols, rows, onData, folder, command = [shellOf(env)] } = options;
  let closed = (): void => undefined;
  const quiet = new Promise<void>((resolve) => {
    closed = resolve;
  });
  let child: BunProcess;
  try {
    child = runtime.spawn(command, {
      cwd: folder !== undefined && isFolder(folder) ? folder : home,
      env: programEnvironment(env),
      terminal: { cols, rows, data: (_terminal, data) => onData(data), exit: () => closed() },
    });
  } catch (error) {
    return failed(error instanceof Error ? error : new Error(String(error)));
  }
  const { terminal, pid } = child;
  let ended = false;
  const finish = async (): Promise<PtyEnd> => {
    const code = await child.exited;
    ended = true;
    // Something in the background may keep the terminal open for as long as it likes.
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      quiet,
      new Promise((resolve) => {
        timer = setTimeout(resolve, REST_MS);
      }),
    ]);
    clearTimeout(timer);
    terminal?.close();
    return { code, ...(child.signalCode === null ? {} : { signal: child.signalCode }) };
  };
  return {
    done: finish(),
    write: (data) => {
      if (!ended) terminal?.write(data);
    },
    resize: (nextCols, nextRows) => {
      if (!ended) terminal?.resize(nextCols, nextRows);
    },
    end: () => {
      if (ended) return;
      // The shell passes it on to what it has started.
      child.kill('SIGHUP');
      terminal?.close();
    },
    busy: async () => {
      if (ended) return null;
      try {
        const group = await foreground(pid);
        return group === null || group <= 0 || group === pid ? null : await nameOf(group);
      } catch {
        // It ended while it was asked about.
        return null;
      }
    },
    folder: async () => {
      if (ended || process.platform !== 'linux') return null;
      return readlink(`/proc/${pid}/cwd`).catch(() => null);
    },
  };
}
