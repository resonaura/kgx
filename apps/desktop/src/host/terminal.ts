/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import { userInfo } from 'node:os';
import type { Pty, PtyEnd, PtyOptions, TerminalPort } from '@kgx/desktop/programs';
import { toHostPath } from '@kgx/yuzu-host/node';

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
interface BunRuntime {
  spawn(
    command: readonly string[],
    options: {
      readonly cwd: string;
      readonly env: NodeJS.ProcessEnv;
      readonly terminal: {
        readonly cols: number;
        readonly rows: number;
        readonly data: (terminal: BunTerminal, data: Uint8Array) => void;
        readonly exit: () => void;
      };
    },
  ): BunProcess;
}

const hasBunTerminal = (value: unknown): value is BunRuntime =>
  process.platform !== 'win32' &&
  typeof value === 'object' &&
  value !== null &&
  'spawn' in value &&
  typeof value.spawn === 'function' &&
  'Terminal' in value;

const isDir = (path: string): boolean =>
  statSync(path, { throwIfNoEntry: false })?.isDirectory() === true;

function defaultShellCommand(env: NodeJS.ProcessEnv): readonly string[] {
  if (process.platform === 'win32') {
    return [env.COMSPEC || 'powershell.exe'];
  }
  const candidate = env.SHELL || userInfo().shell;
  if (candidate && candidate.startsWith('/')) return [candidate, '-l'];
  return ['/bin/sh'];
}

function buildTerminalEnv(env: NodeJS.ProcessEnv, sandboxRoot: string): NodeJS.ProcessEnv {
  return {
    ...env,
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    TERM_PROGRAM: 'yuzuos-dev-stand',
    YUZU_SANDBOX_ROOT: sandboxRoot,
  };
}

function openFallbackShell(options: PtyOptions, cwd: string, env: NodeJS.ProcessEnv): Pty {
  const cmd = options.command ?? defaultShellCommand(env);
  const [exe = '/bin/sh', ...args] = cmd;
  const child = spawn(exe, args, {
    cwd,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let ended = false;
  child.stdout?.on('data', (chunk: Buffer) => options.onData(new Uint8Array(chunk)));
  child.stderr?.on('data', (chunk: Buffer) => options.onData(new Uint8Array(chunk)));
  const done = new Promise<PtyEnd>((resolve) => {
    child.once('close', (code, signal) => {
      ended = true;
      resolve({ code: code ?? 0, ...(signal ? { signal } : {}) });
    });
    child.once('error', () => {
      ended = true;
      resolve({ code: 1 });
    });
  });
  return {
    done,
    write: (data) => {
      if (!ended) child.stdin?.write(data);
    },
    resize: () => undefined,
    end: () => {
      if (!ended) child.kill('SIGTERM');
    },
  };
}

/**
 * Cross-platform real OS terminal port: uses Bun's native PTY on macOS & Linux for full
 * interactive shell support, and falls back cleanly to piped PowerShell/cmd/sh on Windows or Node.
 */
export function createNativeTerminalPort(options: {
  readonly sandboxHostRoot: string;
  readonly copy: (text: string) => void;
  readonly paste: () => string | null;
  readonly openLink: (url: string) => void;
}): TerminalPort {
  const { sandboxHostRoot, copy, paste, openLink } = options;
  return {
    home: sandboxHostRoot,
    copy,
    paste,
    link: openLink,
    open(ptyOptions: PtyOptions): Pty {
      const requested = ptyOptions.folder ? toHostPath(ptyOptions.folder) : undefined;
      const cwd = requested && isDir(requested) ? requested : sandboxHostRoot;
      const env = buildTerminalEnv(process.env, sandboxHostRoot);
      const runtime: unknown = Reflect.get(globalThis, 'Bun');
      if (!hasBunTerminal(runtime)) {
        return openFallbackShell(ptyOptions, cwd, env);
      }
      const cmd = ptyOptions.command ?? defaultShellCommand(env);
      let resolveQuiet = (): void => undefined;
      const quiet = new Promise<void>((r) => {
        resolveQuiet = r;
      });
      const child = runtime.spawn(cmd, {
        cwd,
        env,
        terminal: {
          cols: ptyOptions.cols,
          rows: ptyOptions.rows,
          data: (_term, bytes) => ptyOptions.onData(bytes),
          exit: () => resolveQuiet(),
        },
      });
      let ended = false;
      const done = (async (): Promise<PtyEnd> => {
        const code = await child.exited;
        ended = true;
        await Promise.race([quiet, new Promise((r) => setTimeout(r, 120))]);
        child.terminal?.close();
        return { code, ...(child.signalCode ? { signal: child.signalCode } : {}) };
      })();
      return {
        done,
        write: (data) => {
          if (!ended) child.terminal?.write(data);
        },
        resize: (cols, rows) => {
          if (!ended) child.terminal?.resize(cols, rows);
        },
        end: () => {
          if (ended) return;
          child.kill('SIGHUP');
          child.terminal?.close();
        },
      };
    },
    run(lines, input, signal) {
      return new Promise<string>((resolve, reject) => {
        const shell = process.platform === 'win32' ? 'powershell.exe' : '/bin/sh';
        const args =
          process.platform === 'win32' ? ['-NoProfile', '-Command', lines] : ['-c', lines];
        const child = spawn(shell, args, {
          cwd: sandboxHostRoot,
          env: buildTerminalEnv(process.env, sandboxHostRoot),
          stdio: ['pipe', 'pipe', 'pipe'],
          signal,
        });
        let out = '';
        child.stdout.setEncoding('utf8').on('data', (chunk: string) => (out += chunk));
        child.stderr.setEncoding('utf8').on('data', (chunk: string) => (out += chunk));
        child.once('error', reject);
        child.once('close', () => resolve(out));
        child.stdin.end(input);
      });
    },
  };
}
