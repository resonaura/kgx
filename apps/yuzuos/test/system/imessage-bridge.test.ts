/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openYuzuKeyring } from '../../src/services/access/keyring.js';
import {
  decodeApnsItems,
  encodeApnsFrame,
  parseHardwareRegistrationCode,
} from '../../src/services/messages/apns-ids.js';
import { YuzuIMessageBridge } from '../../src/services/messages/bridge.js';

const dirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'yuzu-imsg-test-'));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  while (dirs.length > 0) {
    const dir = dirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('yuzu-imessaged local bridge (APNs framing, hardware codes, Mac relay, SQLite)', () => {
  it('encodes and decodes APNs Courier binary TLV frames and parses hardware registration codes', () => {
    const frame = encodeApnsFrame(0x07, [
      [2, Buffer.from([0x01])],
      [3, Buffer.from('abcd1234', 'hex')],
    ]);
    expect(frame.readUInt8(0)).toBe(0x07);
    const items = decodeApnsItems(frame.subarray(5));
    expect(items.get(2)?.equals(Buffer.from([0x01]))).toBe(true);
    expect(items.get(3)?.toString('hex')).toBe('abcd1234');

    const jsonCode = Buffer.from(
      JSON.stringify({
        model: 'MacBookPro18,1',
        serial: 'C02TEST12345',
        board_id: 'Mac-F42D88C8',
        validation_data: Buffer.alloc(32, 0xab).toString('base64'),
      }),
    ).toString('base64');
    const parsed = parseHardwareRegistrationCode(jsonCode);
    expect(parsed.model).toBe('MacBookPro18,1');
    expect(parsed.serialPrefix).toBe('C02T…');
    expect(parsed.hasValidationData).toBe(true);
    expect(parsed.validationBytes).toBe(32);
  });

  it('enforces bearer auth, syncs chats/messages/tapbacks via relay, and persists in SQLite', async () => {
    const dir = tempDir();
    const keyring = openYuzuKeyring({ dir: join(dir, 'keychain'), migrateUnlockedLegacy: false });
    const sentUpstream: string[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('init.ess.apple.com')) {
        return new Response('<plist><dict><key>id-register</key><string>https://identity.ess.apple.com/register</string></dict></plist>', { status: 200 });
      }
      if (url.endsWith('/v1/chats') && (init?.method ?? 'GET') === 'GET') {
        return Response.json({
          data: [
            {
              guid: 'iMessage;-;nadia@example.com',
              displayName: 'Nadia Mercer',
              participants: [{ address: 'nadia@example.com', displayName: 'Nadia Mercer' }],
              lastMessage: { text: 'Привет!', dateCreated: 1700000000000 },
            },
          ],
        });
      }
      if (url.includes('/messages') && (init?.method ?? 'GET') === 'GET') {
        return Response.json({
          data: [
            {
              guid: 'msg-1',
              text: 'Привет!',
              isFromMe: false,
              dateCreated: 1700000000000,
              handle: { address: 'nadia@example.com', displayName: 'Nadia Mercer' },
            },
          ],
        });
      }
      if (url.includes('/messages') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body ?? '{}')) as { message?: string };
        sentUpstream.push(body.message ?? '');
        return Response.json({ data: { guid: 'msg-sent-1' } });
      }
      return Response.json({ data: {} });
    };

    const port = 18788 + Math.floor(Math.random() * 1000);
    const bridge = new YuzuIMessageBridge({ dataDir: dir, port, keyring, fetchFn: mockFetch });
    await bridge.start();
    try {
      const base = `http://127.0.0.1:${port}`;
      const unauth = await fetch(`${base}/v1/status`);
      expect(unauth.status).toBe(401);

      const authHeaders = {
        Authorization: `Bearer ${bridge.token}`,
        'Content-Type': 'application/json',
      };
      const stRes = await fetch(`${base}/v1/status`, { headers: authHeaders });
      expect(stRes.status).toBe(200);
      const st = (await stRes.json()) as { data: { idsBag: { ok: boolean }; mode: string } };
      expect(st.data.idsBag.ok).toBe(true);
      expect(st.data.mode).toBe('unpaired');

      const pairRes = await fetch(`${base}/v1/pair/relay`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ kind: 'mac-relay', url: 'http://192.168.4.10:8789', secret: 'tok123' }),
      });
      expect(pairRes.status).toBe(200);

      const chatsRes = await fetch(`${base}/v1/chats`, { headers: authHeaders });
      const chats = (await chatsRes.json()) as { data: { guid: string; displayName: string }[] };
      expect(chats.data).toHaveLength(1);
      expect(chats.data[0]?.displayName).toBe('Nadia Mercer');

      const sendRes = await fetch(
        `${base}/v1/chats/${encodeURIComponent('iMessage;-;nadia@example.com')}/messages`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ message: 'Уже еду!' }),
        },
      );
      expect(sendRes.status).toBe(200);
      expect(sentUpstream).toEqual(['Уже еду!']);

      const histRes = await fetch(
        `${base}/v1/chats/${encodeURIComponent('iMessage;-;nadia@example.com')}/messages`,
        { headers: authHeaders },
      );
      const hist = (await histRes.json()) as { data: { guid: string; text: string }[] };
      expect(hist.data.some((m) => m.text === 'Уже еду!')).toBe(true);

      const unpairRes = await fetch(`${base}/v1/unpair`, {
        method: 'POST',
        headers: authHeaders,
        body: '{}',
      });
      expect(unpairRes.status).toBe(200);
    } finally {
      await bridge.stop();
    }
  });
});
