/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createAppleAuthdClient } from '../../src/services/apple/daemon.js';

describe('createAppleAuthdClient', () => {
  const dirs: string[] = [];

  afterEach(async () => {
    for (const dir of dirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('round-trips JSON-RPC calls and surfaces daemon errors over Unix socket', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'yuzu-authd-test-'));
    dirs.push(dir);
    const socketPath = join(dir, 'authd.sock');

    const server = createServer((socket) => {
      let buf = '';
      socket.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        const nl = buf.indexOf('\n');
        if (nl < 0) return;
        const req = JSON.parse(buf.slice(0, nl)) as { id: number; method: string };
        buf = buf.slice(nl + 1);
        if (req.method === 'auth.diagnostics') {
          socket.write(
            `${JSON.stringify({
              id: req.id,
              result: { adi_provisioned: true, device_id_prefix: 'ABCDEF01…', clock_ok: true },
            })}\n`,
          );
        } else {
          socket.write(
            `${JSON.stringify({
              id: req.id,
              error: { code: -32000, message: `unknown method: ${req.method}` },
            })}\n`,
          );
        }
      });
    });

    await new Promise<void>((resolve) => server.listen(socketPath, resolve));
    try {
      const client = createAppleAuthdClient({
        binaryPath: join(dir, 'missing-binary'),
        socketPath,
      });
      expect(client.available()).toBe(true);

      const diag = await client.call<{ adi_provisioned: boolean; device_id_prefix: string }>(
        'auth.diagnostics',
      );
      expect(diag).toEqual({
        adi_provisioned: true,
        device_id_prefix: 'ABCDEF01…',
        clock_ok: true,
      });

      await expect(client.call('nope.method')).rejects.toThrow('unknown method: nope.method');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
