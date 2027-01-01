/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { messagesFile } from '../../apps/folders.js';
import { YuzuIMessageBridge } from './bridge.js';

export const DEFAULT_IMESSAGE_BRIDGE_PORT = 8788;

export interface LocalBridgeConnection {
  readonly url: string;
  readonly token: string;
  readonly startedHere: boolean;
}

async function isBridgeAlive(port: number, token: string): Promise<boolean> {
  if (!token) return false;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/v1/status`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(1200),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Ensures the local loopback `yuzu-imessaged` bridge is running on `127.0.0.1:8788`,
 * starting it in the background automatically if needed and returning its URL + `0600` token.
 */
export async function ensureLocalIMessageBridge(
  env: NodeJS.ProcessEnv = process.env,
  report: (err: unknown) => void = () => {},
): Promise<LocalBridgeConnection | null> {
  const dataDir = dirname(messagesFile(env));
  const port = Number(env.YUZU_IMESSAGE_PORT ?? DEFAULT_IMESSAGE_BRIDGE_PORT) || DEFAULT_IMESSAGE_BRIDGE_PORT;
  const tokenFile = join(dataDir, 'bridge.token');
  const existingToken = existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : '';

  if (existingToken && (await isBridgeAlive(port, existingToken))) {
    return { url: `http://127.0.0.1:${port}`, token: existingToken, startedHere: false };
  }

  // Spawn detached daemon if `imessaged.ts` is available on disk, or run in-process fallback.
  const selfPath = fileURLToPath(import.meta.url);
  if (existsSync(selfPath) && !selfPath.includes('/dist/programs/')) {
    try {
      const child = spawn(process.execPath, [selfPath, '--daemon'], {
        detached: true,
        stdio: 'ignore',
        env: { ...env, YUZU_IMESSAGE_PORT: String(port) },
      });
      child.unref();
      for (let i = 0; i < 20; i += 1) {
        await new Promise((r) => setTimeout(r, 150));
        const tok = existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : '';
        if (tok && (await isBridgeAlive(port, tok))) {
          return { url: `http://127.0.0.1:${port}`, token: tok, startedHere: true };
        }
      }
    } catch (err) {
      report(err);
    }
  }

  // In-process fallback (used when bundled inside `Messages.app` standalone bundle).
  try {
    const bridge = new YuzuIMessageBridge({ dataDir, port, env });
    await bridge.start();
    return { url: `http://127.0.0.1:${port}`, token: bridge.token, startedHere: true };
  } catch (err) {
    report(err);
    const tok = existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : '';
    if (tok && (await isBridgeAlive(port, tok))) {
      return { url: `http://127.0.0.1:${port}`, token: tok, startedHere: false };
    }
    return null;
  }
}

if (process.argv.includes('--daemon')) {
  void (async () => {
    const dataDir = dirname(messagesFile(process.env));
    const port = Number(process.env.YUZU_IMESSAGE_PORT ?? DEFAULT_IMESSAGE_BRIDGE_PORT) || DEFAULT_IMESSAGE_BRIDGE_PORT;
    const bridge = new YuzuIMessageBridge({ dataDir, port, env: process.env });
    await bridge.start();
    console.log(`yuzu-imessaged listening on http://127.0.0.1:${port}`);
    const shutdown = (): void => {
      void bridge.stop().finally(() => process.exit(0));
    };
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  })();
}
