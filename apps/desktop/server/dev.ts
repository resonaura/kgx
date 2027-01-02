/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, statSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { open as fsOpen } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer as createViteServer, type ViteDevServer } from 'vite';
import { ensureMacOsAppBundle } from '../scripts/macos-app.js';
import { classifyWorkspaceChange, type ChangeClassification } from './classifier.js';
import { buildAtomicNativePatch, cleanupAtomicPatchDir } from './hot-builder.js';
import { createHardenedProxy, YUZU_PROXY_PATH, type HardenedProxyHandler } from './proxy.js';

export interface DevReloadEvent {
  readonly seq: number;
  readonly at: number;
  readonly scope: ChangeClassification['scope'];
  readonly programId?: string;
  readonly path: string;
  readonly summary: string;
  readonly moduleUrl?: string;
  readonly durationMs?: number;
}

const HERE = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(HERE, '..');
const REPO_ROOT = resolve(APP_ROOT, '../..');

const CONTROL_PORT = Number(process.env.YUZU_DEV_CONTROL_PORT ?? 4174);
const WEB_PORT = Number(process.env.YUZU_DEV_WEB_PORT ?? 5174);

const WATCH_DIRS = [
  'apps/desktop/src',
  'apps/desktop/server',
  'packages/components/desktop/src',
  'packages/components/ui/src',
  'packages/components/shell/src',
  'packages/yuzu/host/src',
  'packages/yuzu/files/src',
  'packages/yuzu/monitor/src',
  'packages/platform/desktop/src',
  'crates/engine/packages/native/src',
];

const args = new Set(process.argv.slice(2));
const onlyWeb = args.has('--web');
const onlyNative = args.has('--native');
const runWeb = !onlyNative;
const runNative = !onlyWeb;

const log = (msg: string): void => {
  const ts = new Date().toTimeString().slice(0, 8);
  console.log(`\x1b[90m${ts}\x1b[0m \x1b[36m[yuzu-dev]\x1b[0m ${msg}`);
};

async function main(): Promise<void> {
  let seq = 0;
  let lastEvent: DevReloadEvent | null = null;
  const sseClients = new Set<ServerResponse>();
  const watchers: FSWatcher[] = [];
  let nativeChild: ChildProcess | null = null;
  let nativeAppPid: number | null = null;
  let logTailTimer: ReturnType<typeof setInterval> | null = null;
  let restartingNative = false;
  let viteServer: ViteDevServer | null = null;
  let stopping = false;

  const stopLogTail = (): void => {
    if (logTailTimer) {
      clearInterval(logTailTimer);
      logTailTimer = null;
    }
  };

  const startLogTail = (logFile: string): void => {
    stopLogTail();
    let offset = 0;
    let busy = false;
    logTailTimer = setInterval(() => {
      if (busy || !existsSync(logFile)) return;
      busy = true;
      void (async () => {
        try {
          const size = statSync(logFile).size;
          if (size <= offset) return;
          const fh = await fsOpen(logFile, 'r');
          try {
            const len = size - offset;
            const buf = Buffer.allocUnsafe(len);
            const { bytesRead } = await fh.read(buf, 0, len, offset);
            offset += bytesRead;
            if (bytesRead > 0) process.stdout.write(buf.subarray(0, bytesRead));
          } finally {
            await fh.close();
          }
        } catch {
          // Ignore transient read errors while rotating log.
        } finally {
          busy = false;
        }
      })();
    }, 120);
  };

  const allowedOrigins = [
    `http://localhost:${WEB_PORT}`,
    `http://127.0.0.1:${WEB_PORT}`,
    `http://[::1]:${WEB_PORT}`,
  ];
  let liveProxy: HardenedProxyHandler = createHardenedProxy({ allowedOrigins });

  const broadcast = (event: DevReloadEvent): void => {
    lastEvent = event;
    const frame = `data: ${JSON.stringify(event)}\n\n`;
    for (const res of Array.from(sseClients)) {
      try {
        res.write(frame);
      } catch {
        sseClients.delete(res);
      }
    }
  };

  const spawnNative = (): void => {
    if (!runNative || stopping) return;
    if (nativeChild && !nativeChild.killed) return;
    nativeAppPid = null;
    const entry = resolve(APP_ROOT, 'src/native.tsx');
    const devServerUrl = `http://127.0.0.1:${CONTROL_PORT}`;
    const devWebUrl = `http://localhost:${WEB_PORT}`;
    log(`Launching native YuzuOS Desktop (${process.platform}/${process.arch})…`);

    let child: ChildProcess;
    if (process.platform === 'darwin') {
      // Launch via macOS LaunchServices (`open -n -W`) so `YuzuOS Dev.app` ITSELF is the macOS
      // TCC Responsible Process (matching Accessibility permissions granted to `YuzuOS Dev.app`,
      // rather than inheriting the parent terminal's TCC identity).
      const appBundle = ensureMacOsAppBundle();
      const logDir = resolve(APP_ROOT, '.cache');
      mkdirSync(logDir, { recursive: true });
      const logFile = resolve(logDir, `native-${process.pid}.log`);
      writeFileSync(logFile, '', 'utf8');
      startLogTail(logFile);
      const openArgs = [
        '-n',
        '-W',
        '--env',
        `YUZU_DEV_SERVER_URL=${devServerUrl}`,
        '--env',
        `YUZU_DEV_WEB_URL=${devWebUrl}`,
      ];
      if (process.env.YUZU_DEBUG_GESTURES) {
        openArgs.push('--env', `YUZU_DEBUG_GESTURES=${process.env.YUZU_DEBUG_GESTURES}`);
      }
      openArgs.push('--stdout', logFile, '--stderr', logFile, appBundle);
      child = spawn('open', openArgs, { cwd: REPO_ROOT, stdio: 'inherit' });
    } else {
      child = spawn('bun', ['--conditions=development', entry], {
        cwd: REPO_ROOT,
        stdio: 'inherit',
        env: {
          ...process.env,
          YUZU_DEV_SERVER_URL: devServerUrl,
          YUZU_DEV_WEB_URL: devWebUrl,
        },
      });
    }
    nativeChild = child;
    child.once('exit', (code, signal) => {
      stopLogTail();
      if (nativeChild === child) nativeChild = null;
      nativeAppPid = null;
      if (stopping || restartingNative) return;
      log(`Native desktop exited (${signal ?? `code ${code ?? 0}`}).`);
      if (onlyNative) void shutdown();
    });
  };

  const signalNative = (sig: NodeJS.Signals): void => {
    if (nativeAppPid) {
      try {
        process.kill(nativeAppPid, sig);
      } catch {
        // Process already gone.
      }
    }
    if (nativeChild && !nativeChild.killed) {
      try {
        nativeChild.kill(sig);
      } catch {
        // Process already gone.
      }
    }
  };

  const restartNative = async (reason: string): Promise<void> => {
    if (!runNative || restartingNative) return;
    restartingNative = true;
    try {
      log(`Restarting native host: ${reason}`);
      const current = nativeChild;
      if (current && !current.killed) {
        await new Promise<void>((done) => {
          const timer = setTimeout(() => {
            signalNative('SIGKILL');
            done();
          }, 2500);
          current.once('exit', () => {
            clearTimeout(timer);
            done();
          });
          signalNative('SIGTERM');
        });
      }
      nativeChild = null;
      nativeAppPid = null;
      spawnNative();
    } finally {
      restartingNative = false;
    }
  };

  // Control HTTP + SSE server for atomic reload coordination (localhost-only!)
  const controlServer = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${CONTROL_PORT}`);
    if (url.pathname === '/__yuzu_dev/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write(': connected\n\n');
      if (lastEvent) res.write(`data: ${JSON.stringify(lastEvent)}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }
    if (url.pathname === '/__yuzu_dev/status') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          ok: true,
          platform: process.platform,
          nativeRunning: Boolean(nativeChild && !nativeChild.killed),
          webUrl: runWeb ? `http://localhost:${WEB_PORT}` : null,
          lastEvent,
        }),
      );
      return;
    }
    if (url.pathname === '/__yuzu_dev/register-pid' && req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { pid?: number };
          if (typeof body.pid === 'number' && Number.isInteger(body.pid) && body.pid > 1) {
            nativeAppPid = body.pid;
          }
        } catch {
          // Ignore malformed payload.
        }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    if (url.pathname === '/__yuzu_dev/restart-host' && req.method === 'POST') {
      res.writeHead(202, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ restarting: true }));
      void restartNative('requested from host UI');
      return;
    }
    if (url.pathname === '/__yuzu_dev/reload-ui' && req.method === 'POST') {
      res.writeHead(202, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ reloading: true }));
      void handleFileChange('apps/desktop/src/ui/shell-root.tsx');
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise<void>((resolveListen) =>
    controlServer.listen(CONTROL_PORT, '127.0.0.1', () => resolveListen()),
  );
  log(`Control channel ready at http://127.0.0.1:${CONTROL_PORT}/__yuzu_dev/status`);

  // Standalone Vite 8 WASM demo server (separate from Studio, hot-swappable proxy handler)
  if (runWeb) {
    process.env.YUZU_DEV_DELEGATED_PROXY = '1';
    viteServer = await createViteServer({
      root: APP_ROOT,
      configFile: resolve(APP_ROOT, 'vite.config.ts'),
      server: { port: WEB_PORT, strictPort: false },
      plugins: [
        {
          name: 'yuzu-live-proxy-delegate',
          configureServer(srv) {
            srv.middlewares.use(YUZU_PROXY_PATH, (req, res) => {
              void liveProxy.handle(req, res);
            });
          },
        },
      ],
    });
    await viteServer.listen();
    log(`WASM Demo Stand ready at http://localhost:${WEB_PORT} (hardened proxy active)`);
  }

  // Selective atomic change pipeline with per-file 90ms debounce
  const pending = new Map<string, ReturnType<typeof setTimeout>>();

  const handleFileChange = async (relPath: string): Promise<void> => {
    const info = classifyWorkspaceChange(relPath);
    if (info.scope === 'ignore') return;
    seq += 1;
    const mySeq = seq;

    if (info.scope === 'native-rust') {
      log(`\x1b[33m[native-rust]\x1b[0m ${info.path} — ${info.summary}`);
      broadcast({ seq: mySeq, at: Date.now(), ...info });
      return;
    }

    if (info.scope === 'proxy') {
      const started = performance.now();
      try {
        const mod = (await import(
          `${pathToFileURL(resolve(APP_ROOT, 'server/proxy.ts')).href}?v=${mySeq}`
        )) as { createHardenedProxy: typeof createHardenedProxy };
        liveProxy = mod.createHardenedProxy({ allowedOrigins });
        const ms = Math.round(performance.now() - started);
        log(`\x1b[32m[proxy]\x1b[0m Reloaded hardened proxy in ${ms}ms (${info.path})`);
        broadcast({ seq: mySeq, at: Date.now(), ...info, durationMs: ms });
      } catch (error) {
        log(`\x1b[31m[proxy]\x1b[0m Reload failed: ${String(error)}`);
      }
      return;
    }

    if (info.scope === 'host-service') {
      broadcast({ seq: mySeq, at: Date.now(), ...info });
      await restartNative(info.path);
      return;
    }

    if (info.scope === 'program' || info.scope === 'shell-ui') {
      if (!runNative) {
        // Browser WASM receives native Vite HMR automatically without restarting WASM.
        log(`\x1b[32m[${info.scope}]\x1b[0m Vite HMR handling ${info.path}`);
        broadcast({ seq: mySeq, at: Date.now(), ...info, durationMs: 0 });
        return;
      }
      try {
        const entryRelative =
          info.scope === 'program'
            ? 'apps/desktop/src/ui/shell-root.tsx'
            : 'apps/desktop/src/ui/shell-root.tsx';
        const built = await buildAtomicNativePatch({
          repoRoot: REPO_ROOT,
          entryRelative,
          tag: info.programId ? `prog-${info.programId}` : 'shell-ui',
          seq: mySeq,
          externalizeDesktop: info.path.startsWith('apps/desktop/src/ui/'),
        });
        log(
          `\x1b[32m[${info.scope}]\x1b[0m Atomic patch ready in ${built.durationMs}ms → ${info.summary} (${info.path})`,
        );
        broadcast({
          seq: mySeq,
          at: Date.now(),
          ...info,
          moduleUrl: built.moduleUrl,
          durationMs: built.durationMs,
        });
      } catch (error) {
        log(`\x1b[31m[${info.scope}]\x1b[0m Patch build failed: ${String(error)}`);
      }
    }
  };

  for (const relDir of WATCH_DIRS) {
    const absDir = resolve(REPO_ROOT, relDir);
    try {
      const w = watch(absDir, { recursive: true }, (_eventType, fileName) => {
        if (!fileName) return;
        const fullRel = relative(REPO_ROOT, resolve(absDir, String(fileName)));
        const existing = pending.get(fullRel);
        if (existing) clearTimeout(existing);
        pending.set(
          fullRel,
          setTimeout(() => {
            pending.delete(fullRel);
            void handleFileChange(fullRel);
          }, 90),
        );
      });
      w.on('error', () => undefined);
      watchers.push(w);
    } catch {
      // Optional directory may not exist in sparse checkouts.
    }
  }

  spawnNative();

  const shutdown = async (): Promise<void> => {
    if (stopping) return;
    stopping = true;
    log('Shutting down YuzuOS Desktop Dev Server…');
    for (const w of watchers) w.close();
    for (const res of sseClients) res.end();
    sseClients.clear();
    stopLogTail();
    signalNative('SIGTERM');
    await Promise.allSettled([
      viteServer?.close(),
      new Promise<void>((r) => controlServer.close(() => r())),
      cleanupAtomicPatchDir(),
    ]);
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

void main();
