/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  createUnixRpcClient,
  probeUnixSocket,
  yuzuRuntimeSocket,
  type UnixRpcClient,
} from './ipc.js';

export interface ManagedDaemonSpec {
  readonly name:
    | 'yuzu-apple-authd'
    | 'yuzu-continuityd'
    | 'yuzu-msgd'
    | 'yuzu-mirrord'
    | 'yuzu-mediad'
    | 'yuzu-musicd'
    | 'yuzu-tccd'
    | 'yuzu-stored'
    | 'yuzu-compatd';
  readonly binaryPath: string;
  readonly socketPath: string;
  readonly socketEnvVar: string;
  readonly extraEnv?: Readonly<Record<string, string>>;
}

export interface EcosystemSupervisor {
  readonly appleAuthd: UnixRpcClient;
  readonly continuityd: UnixRpcClient;
  readonly msgd: UnixRpcClient;
  readonly mirrord: UnixRpcClient;
  readonly mediad: UnixRpcClient;
  readonly musicd: UnixRpcClient;
  readonly tccd: UnixRpcClient;
  readonly stored: UnixRpcClient;
  readonly compatd: UnixRpcClient;
  readonly health: () => Promise<{
    readonly appleAuthd: boolean;
    readonly continuityd: boolean;
    readonly msgd: boolean;
    readonly mirrord: boolean;
    readonly mediad: boolean;
    readonly musicd: boolean;
    readonly tccd: boolean;
    readonly stored: boolean;
    readonly compatd: boolean;
  }>;
  readonly stop: () => void;
}

const BACKOFF_MS = [1000, 2000, 5000, 15_000, 30_000] as const;

/**
 * Automatic OS session daemon supervisor: starts `yuzu-apple-authd`, `yuzu-continuityd`, and
 * `yuzu-msgd`, polls `health` readiness, auto-restarts on unexpected exit with exponential
 * backoff, and cleanly terminates owned processes when the YuzuOS session ends.
 */
export function startEcosystemSupervisor(options: {
  readonly appleAuthdBin: string;
  readonly continuitydBin: string;
  readonly msgdBin: string;
  readonly mirrordBin: string;
  readonly mediadBin?: string;
  readonly musicdBin?: string;
  readonly tccdBin?: string;
  readonly storedBin?: string;
  readonly compatdBin?: string;
  readonly lampaWorkerPath?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly report: (message: string) => void;
}): EcosystemSupervisor {
  const env = options.env ?? process.env;
  const appleSock = yuzuRuntimeSocket('apple-authd.sock', 'YUZU_APPLE_AUTHD_SOCKET', env);
  const contSock = yuzuRuntimeSocket('continuityd.sock', 'YUZU_CONTINUITYD_SOCKET', env);
  const msgdSock = yuzuRuntimeSocket('msgd.sock', 'YUZU_MSGD_SOCKET', env);
  const mirrordSock = yuzuRuntimeSocket('mirrord.sock', 'YUZU_MIRRORD_SOCKET', env);
  const mediadSock = yuzuRuntimeSocket('mediad.sock', 'YUZU_MEDIAD_SOCKET', env);
  const musicdSock = yuzuRuntimeSocket('musicd.sock', 'YUZU_MUSICD_SOCKET', env);
  const tccdSock = yuzuRuntimeSocket('tccd.sock', 'YUZU_TCCD_SOCKET', env);
  const storedSock = yuzuRuntimeSocket('stored.sock', 'YUZU_STORED_SOCKET', env);
  const compatdSock = yuzuRuntimeSocket('compatd.sock', 'YUZU_COMPATD_SOCKET', env);

  const specs: readonly ManagedDaemonSpec[] = [
    {
      name: 'yuzu-apple-authd',
      binaryPath: options.appleAuthdBin,
      socketPath: appleSock,
      socketEnvVar: 'YUZU_APPLE_AUTHD_SOCKET',
    },
    {
      name: 'yuzu-continuityd',
      binaryPath: options.continuitydBin,
      socketPath: contSock,
      socketEnvVar: 'YUZU_CONTINUITYD_SOCKET',
      extraEnv: { YUZU_MSGD_SOCKET: msgdSock },
    },
    {
      name: 'yuzu-msgd',
      binaryPath: options.msgdBin,
      socketPath: msgdSock,
      socketEnvVar: 'YUZU_MSGD_SOCKET',
      extraEnv: { YUZU_APPLE_AUTHD_SOCKET: appleSock },
    },
    {
      name: 'yuzu-mirrord',
      binaryPath: options.mirrordBin,
      socketPath: mirrordSock,
      socketEnvVar: 'YUZU_MIRRORD_SOCKET',
      extraEnv: { YUZU_CONTINUITYD_SOCKET: contSock },
    },
    {
      name: 'yuzu-mediad',
      binaryPath: options.mediadBin ?? '',
      socketPath: mediadSock,
      socketEnvVar: 'YUZU_MEDIAD_SOCKET',
      ...(options.lampaWorkerPath
        ? { extraEnv: { YUZU_LAMPA_WORKER: options.lampaWorkerPath } }
        : {}),
    },
    {
      name: 'yuzu-tccd',
      binaryPath: options.tccdBin ?? '',
      socketPath: tccdSock,
      socketEnvVar: 'YUZU_TCCD_SOCKET',
    },
    {
      name: 'yuzu-stored',
      binaryPath: options.storedBin ?? '',
      socketPath: storedSock,
      socketEnvVar: 'YUZU_STORED_SOCKET',
      extraEnv: { YUZU_TCCD_SOCKET: tccdSock },
    },
    {
      name: 'yuzu-compatd',
      binaryPath: options.compatdBin ?? '',
      socketPath: compatdSock,
      socketEnvVar: 'YUZU_COMPATD_SOCKET',
      extraEnv: { YUZU_TCCD_SOCKET: tccdSock },
    },
    {
      name: 'yuzu-musicd',
      binaryPath: options.musicdBin ?? '',
      socketPath: musicdSock,
      socketEnvVar: 'YUZU_MUSICD_SOCKET',
      extraEnv: { YUZU_TCCD_SOCKET: tccdSock },
    },
  ];

  let stopped = false;
  const children = new Map<string, ChildProcess>();
  const restarts = new Map<string, number>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  const ensureOne = async (spec: ManagedDaemonSpec): Promise<boolean> => {
    if (stopped) return false;
    if (await probeUnixSocket(spec.socketPath)) return true;
    if (!existsSync(spec.binaryPath)) return false;

    if (!children.has(spec.name)) {
      try {
        mkdirSync(dirname(spec.socketPath), { recursive: true, mode: 0o700 });
        const child = spawn(spec.binaryPath, [], {
          env: {
            ...env,
            [spec.socketEnvVar]: spec.socketPath,
            ...spec.extraEnv,
          },
          stdio: 'ignore',
        });
        children.set(spec.name, child);
        child.once('error', (err) => options.report(`${spec.name} failed: ${err.message}`));
        child.once('close', (code, signal) => {
          children.delete(spec.name);
          if (stopped) return;
          const attempt = restarts.get(spec.name) ?? 0;
          restarts.set(spec.name, attempt + 1);
          const delay = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)] ?? 30_000;
          options.report(
            `${spec.name} exited (code=${String(code)}, signal=${String(signal)}); restarting in ${delay}ms`,
          );
          const t = setTimeout(() => {
            timers.delete(spec.name);
            void ensureOne(spec);
          }, delay);
          if (typeof t.unref === 'function') t.unref();
          timers.set(spec.name, t);
        });
      } catch (err) {
        options.report(`${spec.name} spawn failed: ${String(err)}`);
        return false;
      }
    }

    for (let i = 0; i < 25; i += 1) {
      await new Promise((r) => setTimeout(r, 120));
      if (await probeUnixSocket(spec.socketPath)) {
        restarts.set(spec.name, 0);
        return true;
      }
    }
    return false;
  };

  // Boot all three ecosystem daemons immediately in the background when the session starts.
  for (const spec of specs) {
    void ensureOne(spec);
  }

  const makeClient = (spec: ManagedDaemonSpec): UnixRpcClient =>
    createUnixRpcClient({
      socketPath: spec.socketPath,
      binaryPath: spec.binaryPath,
      ensureRunning: () => ensureOne(spec),
      report: options.report,
    });

  const appleAuthd = makeClient(specs[0]!);
  const continuityd = makeClient(specs[1]!);
  const msgd = makeClient(specs[2]!);
  const mirrord = makeClient(specs[3]!);
  const mediad = makeClient(specs[4]!);
  const tccd = makeClient(specs[5]!);
  const stored = makeClient(specs[6]!);
  const compatd = makeClient(specs[7]!);
  const musicd = makeClient(specs[8]!);

  return {
    appleAuthd,
    continuityd,
    msgd,
    mirrord,
    mediad,
    musicd,
    tccd,
    stored,
    compatd,
    health: async () => {
      const check = async (client: UnixRpcClient): Promise<boolean> => {
        try {
          const res = await client.call<{ readonly ok?: boolean }>('health', {}, 1500);
          return res?.ok === true;
        } catch {
          return false;
        }
      };
      const [a, c, m, mr, md, mu, tc, st, cp] = await Promise.all([
        check(appleAuthd),
        check(continuityd),
        check(msgd),
        check(mirrord),
        check(mediad),
        check(musicd),
        check(tccd),
        check(stored),
        check(compatd),
      ]);
      return {
        appleAuthd: a,
        continuityd: c,
        msgd: m,
        mirrord: mr,
        mediad: md,
        musicd: mu,
        tccd: tc,
        stored: st,
        compatd: cp,
      };
    },
    stop: () => {
      stopped = true;
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      for (const child of children.values()) {
        try {
          child.kill('SIGTERM');
        } catch {
          // Process already exited.
        }
      }
      children.clear();
    },
  };
}
