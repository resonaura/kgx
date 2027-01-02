/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync } from 'node:fs';
import { createConnection, type Socket } from 'node:net';
import { join } from 'node:path';

export interface UnixRpcClient {
  readonly socketPath: string;
  available(): boolean;
  call<T>(
    method: string,
    params?: Readonly<Record<string, unknown>>,
    timeoutMs?: number,
  ): Promise<T>;
  subscribe(onEvent: (event: Readonly<Record<string, unknown>>) => void): () => void;
}

export function yuzuRuntimeSocket(
  name: string,
  envVar: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const custom = env[envVar]?.trim();
  if (custom) return custom;
  const runtime = env.XDG_RUNTIME_DIR?.trim() || '/tmp';
  return join(runtime, 'yuzu', name);
}

/** Checks whether a local Unix Domain Socket is currently accepting connections. */
export function probeUnixSocket(socketPath: string, timeoutMs = 400): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = createConnection(socketPath);
    let done = false;
    const finish = (ok: boolean): void => {
      if (done) return;
      done = true;
      sock.destroy();
      resolve(ok);
    };
    sock.setTimeout(timeoutMs, () => finish(false));
    sock.once('connect', () => finish(true));
    sock.once('error', () => finish(false));
  });
}

/**
 * Shared newline-delimited JSON-RPC 2.0 + streaming `events.subscribe` client for
 * `yuzu-apple-authd`, `yuzu-continuityd`, and `yuzu-msgd`.
 */
export function createUnixRpcClient(options: {
  readonly socketPath: string;
  readonly binaryPath?: string;
  readonly ensureRunning?: () => Promise<boolean>;
  readonly defaultTimeoutMs?: number;
  readonly report?: (message: string) => void;
}): UnixRpcClient {
  const defaultTimeout = options.defaultTimeoutMs ?? 20_000;
  let seq = 1;

  const callRaw = <T>(
    method: string,
    params: Readonly<Record<string, unknown>>,
    timeoutMs: number,
  ): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const id = seq;
      seq += 1;
      const sock = createConnection(options.socketPath);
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
      sock.once('close', () => finish(() => reject(new Error(`${method}: disconnected`))));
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
            readonly error?: string | { readonly message?: string };
          };
          if (parsed.error) {
            finish(() => reject(new Error(typeof parsed.error === 'string' ? parsed.error : parsed.error?.message || `${method} failed`)));
          } else {
            finish(() => resolve(parsed.result as T));
          }
        } catch (err) {
          finish(() => reject(err));
        }
      });
    });

  return {
    socketPath: options.socketPath,
    available: () =>
      existsSync(options.socketPath) ||
      Boolean(options.binaryPath && existsSync(options.binaryPath)),
    call: async <T>(
      method: string,
      params: Readonly<Record<string, unknown>> = {},
      timeoutMs = defaultTimeout,
    ): Promise<T> => {
      if (!(await probeUnixSocket(options.socketPath)) && options.ensureRunning) {
        const up = await options.ensureRunning();
        if (!up) {
          throw new Error(`Daemon socket ${options.socketPath} is unavailable`);
        }
      }
      return callRaw<T>(method, params, timeoutMs);
    },
    subscribe: (onEvent) => {
      let stopped = false;
      let activeSock: Socket | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let backoffMs = 500;

      const connect = (): void => {
        if (stopped) return;
        const sock = createConnection(options.socketPath);
        activeSock = sock;
        let buf = '';
        sock.once('connect', () => {
          sock.write(`${JSON.stringify({ id: 0, method: 'events.subscribe', params: {} })}\n`);
        });
        sock.on('data', (chunk: Buffer) => {
          buf += chunk.toString('utf8');
          for (;;) {
            const nl = buf.indexOf('\n');
            if (nl < 0) break;
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            try {
              const parsed = JSON.parse(line) as Record<string, unknown>;
              backoffMs = 500;
              if (typeof parsed.event === 'string') onEvent(parsed);
            } catch {
              // Ignore non-JSON lines on stream.
            }
          }
        });
        const scheduleReconnect = (): void => {
          // An unsuccessful connection emits both error and close. Retire the socket once.
          if (activeSock !== sock) return;
          activeSock = null;
          sock.destroy();
          if (stopped) return;
          const wait = backoffMs;
          backoffMs = Math.min(15_000, backoffMs * 2);
          timer = setTimeout(connect, wait);
          if (typeof timer.unref === 'function') timer.unref();
        };
        sock.once('error', scheduleReconnect);
        sock.once('close', scheduleReconnect);
      };

      connect();
      return () => {
        stopped = true;
        if (timer) clearTimeout(timer);
        activeSock?.destroy();
        activeSock = null;
      };
    },
  };
}
