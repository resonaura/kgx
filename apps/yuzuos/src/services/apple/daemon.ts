/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import type { NativeAppleAuthRpc } from '@kgx/desktop/programs';

const DEFAULT_TIMEOUT_MS = 35_000;
const LOGIN_TIMEOUT_MS = 120_000;

export function appleAuthdSocketPath(env: NodeJS.ProcessEnv = process.env): string {
  const custom = env.YUZU_APPLE_AUTHD_SOCKET?.trim();
  if (custom) return custom;
  const runtime = env.XDG_RUNTIME_DIR?.trim() || '/tmp';
  const unified = join(runtime, 'yuzu', 'apple-authd.sock');
  if (existsSync(unified)) return unified;
  const legacy = join(runtime, 'yuzu-apple-authd.sock');
  return existsSync(legacy) ? legacy : unified;
}

export function appleAuthdBinaryPath(root: string): string {
  return join(root, 'dist', 'apple', 'yuzu-apple-authd');
}

/** Spawns `yuzu-apple-authd` in the background if the binary exists and the socket is not yet live. */
export async function ensureAppleAuthdRunning(options: {
  readonly binaryPath: string;
  readonly socketPath?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly report?: (message: string) => void;
}): Promise<boolean> {
  const env = options.env ?? process.env;
  const socketPath = options.socketPath ?? appleAuthdSocketPath(env);
  if (await canConnect(socketPath)) return true;
  if (!existsSync(options.binaryPath)) return false;

  try {
    const child = spawn(options.binaryPath, [], {
      env: { ...env, YUZU_APPLE_AUTHD_SOCKET: socketPath },
      stdio: 'ignore',
      detached: true,
    });
    child.unref();
  } catch (error) {
    options.report?.(`yuzu-apple-authd spawn: ${String(error)}`);
    return false;
  }

  for (let i = 0; i < 25; i += 1) {
    await new Promise((r) => setTimeout(r, 120));
    if (await canConnect(socketPath)) return true;
  }
  return false;
}

function canConnect(socketPath: string): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = createConnection(socketPath);
    const done = (ok: boolean): void => {
      sock.destroy();
      resolve(ok);
    };
    sock.setTimeout(500, () => done(false));
    sock.once('connect', () => done(true));
    sock.once('error', () => done(false));
  });
}

/** Creates a newline-delimited JSON-RPC client talking to `yuzu-apple-authd` over its Unix socket. */
export function createAppleAuthdClient(options: {
  readonly binaryPath: string;
  readonly socketPath?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly report?: (message: string) => void;
}): NativeAppleAuthRpc {
  const env = options.env ?? process.env;
  const socketPath = options.socketPath ?? appleAuthdSocketPath(env);
  let seq = 1;

  const callOnce = <T>(
    method: string,
    params: Readonly<Record<string, unknown>>,
    timeoutMs: number,
  ): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const id = seq;
      seq += 1;
      const sock = createConnection(socketPath);
      let buf = '';
      let settled = false;
      const finish = (fn: () => void): void => {
        if (settled) return;
        settled = true;
        sock.destroy();
        fn();
      };
      sock.setTimeout(timeoutMs, () => finish(() => reject(new Error(`${method}: timeout`))));
      sock.once('error', (err) => finish(() => reject(err)));
      sock.once('connect', () => {
        sock.write(`${JSON.stringify({ id, method, params })}\n`);
      });
      sock.on('data', (chunk: Buffer) => {
        buf += chunk.toString('utf8');
        const nl = buf.indexOf('\n');
        if (nl < 0) return;
        const line = buf.slice(0, nl).trim();
        try {
          const parsed = JSON.parse(line) as {
            readonly result?: T;
            readonly error?: { readonly message?: string };
          };
          if (parsed.error) {
            finish(() => reject(new Error(parsed.error?.message || `${method} failed`)));
          } else {
            finish(() => resolve(parsed.result as T));
          }
        } catch (err) {
          finish(() => reject(err));
        }
      });
    });

  return {
    available: () => existsSync(socketPath) || existsSync(options.binaryPath),
    call: async <T>(method: string, params: Readonly<Record<string, unknown>> = {}): Promise<T> => {
      const ready = await ensureAppleAuthdRunning({
        binaryPath: options.binaryPath,
        socketPath,
        env,
        report: options.report,
      });
      if (!ready) throw new Error('yuzu-apple-authd daemon is not installed or running');
      const timeout = method === 'auth.login' ? LOGIN_TIMEOUT_MS : DEFAULT_TIMEOUT_MS;
      return callOnce<T>(method, params, timeout);
    },
  };
}
