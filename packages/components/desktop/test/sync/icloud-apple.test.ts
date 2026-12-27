/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  ICloudNotesClient,
  SRP_G_2048,
  SRP_N_2048,
  SRP_N_BYTES,
  base64ToBytes,
  bigIntToBytes,
  bytesToBase64,
  bytesToBigInt,
  decodeAppleNoteProtobuf,
  deriveAppleSrpPassword,
  modPow,
  sha256,
  signInAppleICloud,
  verifyApple2FA,
  type AppleSrpProtocol,
} from '../../src/programs/sync/index.js';

const enc = new TextEncoder();

function encodeVarint(val: number): Uint8Array {
  const bytes: number[] = [];
  let v = val >>> 0;
  while (v >= 0x80) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v);
  return new Uint8Array(bytes);
}

function concat(...parts: readonly Uint8Array[]): Uint8Array {
  const len = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(len);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const fieldVarint = (num: number, val: number): Uint8Array =>
  concat(encodeVarint((num << 3) | 0), encodeVarint(val));

const fieldBytes = (num: number, payload: Uint8Array): Uint8Array =>
  concat(encodeVarint((num << 3) | 2), encodeVarint(payload.length), payload);

const fieldString = (num: number, text: string): Uint8Array => fieldBytes(num, enc.encode(text));

async function gzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** In-memory RFC 5054 2048-bit Apple GSA-SRP6a server verifier supporting s2k, s2k_fo & 2FA. */
function createMockAppleServer(params: {
  readonly accountName: string;
  readonly password: string;
  readonly protocol: AppleSrpProtocol;
  readonly require2FA: boolean;
  readonly expectedCode?: string;
}): typeof fetch {
  const salt = new Uint8Array([
    11, 22, 33, 44, 55, 66, 77, 88, 99, 100, 101, 102, 103, 104, 105, 106,
  ]);
  const iterations = 1000;
  const serverPrivateB = 0x123456789abcdef123456789abcdef123456789abcdef123456789abcdef123n;
  let storedA = 0n;
  let storedB = 0n;
  let expectedM1 = '';
  let expectedM2 = '';

  return async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};

    if (url.endsWith('/signin/init')) {
      storedA = bytesToBigInt(base64ToBytes(String(body.a)));
      const derived = await deriveAppleSrpPassword(
        params.password,
        salt,
        iterations,
        params.protocol,
      );
      const inner = await sha256(enc.encode(':'), derived);
      const x = bytesToBigInt(await sha256(salt, inner));
      const v = modPow(SRP_G_2048, x, SRP_N_2048);

      const nBytes = bigIntToBytes(SRP_N_2048, SRP_N_BYTES);
      const gBytes = bigIntToBytes(SRP_G_2048, SRP_N_BYTES);
      const k = bytesToBigInt(await sha256(nBytes, gBytes));
      storedB = (k * v + modPow(SRP_G_2048, serverPrivateB, SRP_N_2048)) % SRP_N_2048;

      const aBytes = bigIntToBytes(storedA, SRP_N_BYTES);
      const bBytes = bigIntToBytes(storedB, SRP_N_BYTES);
      const u = bytesToBigInt(await sha256(aBytes, bBytes));
      const S = modPow(
        (storedA * modPow(v, u, SRP_N_2048)) % SRP_N_2048,
        serverPrivateB,
        SRP_N_2048,
      );
      const K = await sha256(bigIntToBytes(S, SRP_N_BYTES));

      const hN = await sha256(nBytes);
      const hG = await sha256(gBytes);
      const xorNg = new Uint8Array(hN.length);
      for (let i = 0; i < hN.length; i += 1) xorNg[i] = hN[i]! ^ hG[i]!;
      const hI = await sha256(enc.encode(params.accountName));

      const M1 = await sha256(xorNg, hI, salt, aBytes, bBytes, K);
      const M2 = await sha256(aBytes, M1, K);
      expectedM1 = bytesToBase64(M1);
      expectedM2 = bytesToBase64(M2);

      return new Response(
        JSON.stringify({
          protocol: params.protocol,
          salt: bytesToBase64(salt),
          iteration: iterations,
          b: bytesToBase64(bBytes),
          c: 'challenge-token-xyz',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.includes('/signin/complete')) {
      if (body.m1 !== expectedM1 || body.m2 !== expectedM2) {
        return new Response(JSON.stringify({ error: 'invalid_proof' }), { status: 401 });
      }
      if (params.require2FA) {
        return new Response(JSON.stringify({ authType: 'hsa2' }), {
          status: 409,
          headers: { 'X-Apple-ID-Session-Id': 'sess-2fa-001', scnt: 'scnt-001' },
        });
      }
      return new Response(JSON.stringify({ authType: 'sa' }), {
        status: 200,
        headers: { 'X-Apple-Session-Token': 'direct-web-auth-token' },
      });
    }

    if (url.endsWith('/verify/trusteddevice/securitycode')) {
      const code = (body.securityCode as { readonly code?: string } | undefined)?.code;
      if (code !== (params.expectedCode ?? '654321')) {
        return new Response(JSON.stringify({ error: 'bad_code' }), { status: 400 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }

    if (url.endsWith('/2sv/trust')) {
      return new Response(JSON.stringify({ trusted: true }), {
        status: 200,
        headers: {
          'X-Apple-Session-Token': 'verified-ds-web-auth',
          'X-Apple-Twosv-Trust-Token': 'trusted-device-token',
        },
      });
    }

    if (url.endsWith('/setup/ws/1/accountLogin')) {
      return new Response(
        JSON.stringify({
          dsInfo: { dsid: '987654321', fullName: 'Andrii Vynohradov' },
          webservices: { ckdatabasews: { url: 'https://p42-ckdatabasews.icloud.com' } },
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': 'X-APPLE-WEBAUTH-TOKEN=cookie-abc; Path=/',
          },
        },
      );
    }

    return new Response('not found', { status: 404 });
  };
}

describe('Apple GSA-SRP6a cryptographic authentication', () => {
  it('completes full SRP-6a + 2FA + accountLogin handshake with s2k_fo and never stores plaintext password', async () => {
    const fetchFn = createMockAppleServer({
      accountName: 'user@icloud.com',
      password: 'correct-horse-battery-staple',
      protocol: 's2k_fo',
      require2FA: true,
      expectedCode: '654321',
    });

    const step1 = await signInAppleICloud('user@icloud.com', 'correct-horse-battery-staple', {
      fetchFn,
    });
    expect(step1.status).toBe('2fa-required');
    if (step1.status !== '2fa-required') return;

    const session = await verifyApple2FA(step1, '654321', { fetchFn });
    expect(session.dsid).toBe('987654321');
    expect(session.fullName).toBe('Andrii Vynohradov');
    expect(session.ckDatabaseWsUrl).toBe('https://p42-ckdatabasews.icloud.com');
    expect(JSON.stringify(session)).not.toContain('correct-horse-battery-staple');
  });

  it('completes direct s2k SRP-6a login and rejects wrong passwords cryptographically', async () => {
    const fetchFn = createMockAppleServer({
      accountName: 'user@icloud.com',
      password: 'top-secret-password',
      protocol: 's2k',
      require2FA: false,
    });

    const ok = await signInAppleICloud('user@icloud.com', 'top-secret-password', { fetchFn });
    expect(ok.status).toBe('authenticated');

    await expect(
      signInAppleICloud('user@icloud.com', 'wrong-password', { fetchFn }),
    ).rejects.toThrow(/401/);
  });
});

describe('Apple Notes Protobuf + Gzip decoder & iCloud Notes CloudKit client', () => {
  it('decodes gzipped binary NoteStoreProto with headings, checklists, quotes, code, and links', async () => {
    const text = 'Trip Plan\nPack List\nPassport\nCharger\nRemember flight\nconst ok = 1;\nDocs';
    const mkStyle = (styleType: number, extra: Uint8Array[] = []): Uint8Array =>
      concat(fieldVarint(1, styleType), ...extra);
    const mkRun = (len: number, parts: Uint8Array[]): Uint8Array =>
      concat(fieldVarint(1, len), ...parts);

    const checklistDone = fieldBytes(5, fieldVarint(2, 1));
    const checklistOpen = fieldBytes(5, fieldVarint(2, 0));

    const runs = [
      mkRun('Trip Plan\n'.length, [fieldBytes(2, mkStyle(0))]),
      mkRun('Pack List\n'.length, [fieldBytes(2, mkStyle(1))]),
      mkRun('Passport\n'.length, [fieldBytes(2, mkStyle(103, [checklistDone]))]),
      mkRun('Charger\n'.length, [fieldBytes(2, mkStyle(103, [checklistOpen]))]),
      mkRun('Remember flight\n'.length, [
        fieldBytes(2, mkStyle(-1, [fieldVarint(8, 1)])),
        fieldVarint(5, 1),
      ]),
      mkRun('const ok = 1;\n'.length, [fieldBytes(2, mkStyle(4))]),
      mkRun('Docs'.length, [fieldString(9, 'https://example.com')]),
    ];

    const noteMsg = concat(fieldString(2, text), ...runs.map((r) => fieldBytes(5, r)));
    const docMsg = concat(fieldVarint(2, 0), fieldBytes(3, noteMsg));
    const rootMsg = fieldBytes(2, docMsg);
    const compressed = await gzipBytes(rootMsg);

    const decoded = await decodeAppleNoteProtobuf(compressed);
    expect(decoded.markdown).toContain('# Trip Plan');
    expect(decoded.markdown).toContain('## Pack List');
    expect(decoded.markdown).toContain('- [x] Passport');
    expect(decoded.markdown).toContain('- [ ] Charger');
    expect(decoded.markdown).toContain('> **Remember flight**');
    expect(decoded.markdown).toContain('```\nconst ok = 1;\n```');
    expect(decoded.markdown).toContain('[Docs](https://example.com)');

    const mockFetch: typeof fetch = async (_url, init) => {
      const req = JSON.parse(String(init?.body ?? '{}')) as { query?: { recordType?: string } };
      if (req.query?.recordType === 'Folder') {
        return new Response(
          JSON.stringify({
            records: [
              {
                recordName: 'folder-travel',
                recordType: 'Folder',
                fields: { TitleEncrypted: { value: bytesToBase64(enc.encode('Travel')) } },
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          records: [
            {
              recordName: 'note-1',
              recordType: 'Note',
              fields: {
                TitleEncrypted: { value: bytesToBase64(enc.encode('Trip Plan')) },
                Folder: { value: { recordName: 'folder-travel' } },
                TextData: { value: bytesToBase64(compressed) },
                IsPinned: { value: 1 },
              },
            },
          ],
        }),
        { status: 200 },
      );
    };

    const client = new ICloudNotesClient(
      {
        accountName: 'user@icloud.com',
        dsid: '1',
        ckDatabaseWsUrl: 'https://p42-ckdatabasews.icloud.com',
        sessionToken: 'tok',
      },
      mockFetch,
    );
    const pulled = await client.fetchNotes();
    expect(pulled.folders).toHaveLength(1);
    expect(pulled.notes[0]?.folderName).toBe('Travel');
    expect(pulled.notes[0]?.isPinned).toBe(true);
    expect(pulled.notes[0]?.markdown).toContain('- [x] Passport');
  });
});
