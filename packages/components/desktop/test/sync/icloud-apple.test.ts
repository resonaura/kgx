/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import {
  AppleAccount,
  AppleSignIn,
  appleNotes,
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
  type AppleKeep,
  type AppleStep,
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
    const asked = new Headers(init?.headers);
    if (url.includes('idmsa') && asked.get('X-Apple-OAuth-Client-Id') === null)
      return new Response('<html>503</html>', { status: 503 });
    if (url.endsWith('/appleauth/auth')) {
      const trustedPhoneNumbers = [{ id: 7, numberWithDialCode: '+1 (•••) •••-••42' }];
      return Response.json({ trustedPhoneNumbers }, { status: 409 });
    }
    if (init?.method === 'PUT') return Response.json({}, { status: 202 });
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
      const trusted = Array.isArray(body.trustTokens) && body.trustTokens.length > 0;
      if (params.require2FA && !trusted) {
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

    if (
      url.endsWith('/verify/trusteddevice/securitycode') ||
      url.endsWith('/verify/phone/securitycode')
    ) {
      const code = (body.securityCode as { readonly code?: string } | undefined)?.code;
      if (code !== (params.expectedCode ?? '654321')) {
        return new Response(JSON.stringify({ error: 'bad_code' }), { status: 400 });
      }
      if (asked.get('scnt') !== 'scnt-001') return Response.json({}, { status: 401 });
      // A right code is a conflict too.
      return Response.json({ securityCode: { code, valid: true } }, { status: 409 });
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
          dsInfo: { dsid: '987654321', fullName: 'Pat Doe' },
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

const PASSWORD = 'correct-horse-battery-staple';
const ADDRESS = 'user@icloud.com';
const SERVER = {
  accountName: ADDRESS,
  password: PASSWORD,
  protocol: 's2k_fo',
  require2FA: true,
} as const;

function memory(secure = false): AppleKeep & { text: string | null } {
  const keep = {
    secure,
    text: null as string | null,
    get: () => Promise.resolve(keep.text),
    set: (text: string | null) => {
      keep.text = text;
      return Promise.resolve();
    },
  };
  return keep;
}
const settled = (account: AppleAccount) =>
  vi.waitFor(() => expect(account.state.state().step).not.toBe('wait'));

describe('the sign-in to an Apple Account', () => {
  it('goes by the password and a code of a device to a session without the password', async () => {
    const seen: { method: string; url: string; origin: string | null }[] = [];
    const base = createMockAppleServer(SERVER);
    const fetchFn: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      seen.push({
        method: init?.method ?? 'GET',
        url,
        origin: new Headers(init?.headers).get('Origin'),
      });
      return base(input, init);
    };
    const signIn = new AppleSignIn(ADDRESS, { fetchFn });
    const step: AppleStep = await signIn.begin(PASSWORD);
    expect(step).toMatchObject({ kind: 'code', to: 'device', phones: [{ id: 7 }] });
    // Must NOT automatically PUT /verify/trusteddevice/securitycode after 409 (which would invalidate the first code).
    expect(seen.some((r) => r.method === 'PUT' && r.url.includes('securitycode'))).toBe(false);
    await expect(signIn.enter('111111')).rejects.toMatchObject({ problem: 'code' });
    const session = await signIn.enter('654 321');
    // Every idmsa /appleauth/auth request keeps Origin = https://idmsa.apple.com.
    for (const req of seen.filter((r) => r.url.includes('idmsa.apple.com'))) {
      expect(req.origin).toBe('https://idmsa.apple.com');
    }
    expect(session).toMatchObject({
      person: '987654321',
      name: 'Pat Doe',
      trust: 'trusted-device-token',
      services: { ckdatabasews: 'https://p42-ckdatabasews.icloud.com' },
    });
    expect(session.cookies.icloud).toContain('X-APPLE-WEBAUTH-TOKEN=cookie-abc');
    expect(session.cookies.apple).toBe('');
    expect(JSON.stringify(session)).not.toContain(PASSWORD);
  });

  it('takes a code from a phone', async () => {
    const signIn = new AppleSignIn(ADDRESS, { fetchFn: createMockAppleServer(SERVER) });
    await signIn.begin(PASSWORD);
    expect(await signIn.text(7)).toMatchObject({ to: 'phone' });
    expect((await signIn.enter('654321')).name).toBe('Pat Doe');
  });

  it('goes without a code by the older protocol, and refuses a wrong password', async () => {
    const fetchFn = createMockAppleServer({ ...SERVER, protocol: 's2k', require2FA: false });
    expect((await new AppleSignIn(ADDRESS, { fetchFn }).begin(PASSWORD)).kind).toBe('in');
    await expect(new AppleSignIn(ADDRESS, { fetchFn }).begin('wrong')).rejects.toMatchObject({
      problem: 'password',
    });
  });

  it('is kept for all programs, and is forgotten with the sign-out', async () => {
    const [keep, report] = [memory(), vi.fn()];
    const wire = { fetchFn: createMockAppleServer(SERVER) };
    const account = new AppleAccount(keep, report, wire);
    account.start();
    await settled(account);
    await account.signIn(` ${ADDRESS} `, PASSWORD);
    expect(account.state.state()).toMatchObject({ step: 'code', busy: false });
    await account.enter('000000');
    expect(account.state.state()).toMatchObject({ step: 'code', problem: 'code' });
    await account.enter('654321');
    expect(account.state.state()).toMatchObject({ step: 'in', name: 'Pat Doe' });
    expect(keep.text).not.toContain(PASSWORD);

    const other = new AppleAccount(keep, report, wire);
    other.start();
    await settled(other);
    expect(other.state.state()).toMatchObject({ step: 'in', address: ADDRESS });
    other.allow(false);
    expect(other.state.state().step).toBe('out');
    expect(other.has('ckdatabasews')).toBe(false);

    await account.signOut();
    expect(account.state.state().step).toBe('out');
    expect(keep.text).toBeNull();
  });

  it('opens a session that ran out again, and keeps the trust when Apple refuses', async () => {
    const [keep, report] = [memory(), vi.fn()];
    const server = createMockAppleServer(SERVER);
    let [stale, over] = [false, false];
    const fetchFn: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('ckdatabasews')) {
        const status = stale ? 421 : 200;
        return Response.json({ fine: true }, { status });
      }
      if (url.endsWith('/accountLogin')) {
        if (over) return Response.json({}, { status: 421 });
        stale = false;
      }
      return server(input, init);
    };
    const account = new AppleAccount(keep, report, { fetchFn, srpCooldownMs: 0 });
    account.start();
    await settled(account);
    await account.signIn(ADDRESS, PASSWORD);
    await account.enter('654321');
    stale = true;
    expect(await account.ask('ckdatabasews', '/x')).toEqual({ fine: true });
    [stale, over] = [true, true];
    await expect(account.ask('ckdatabasews', '/x')).rejects.toMatchObject({ problem: 'expired' });
    expect(account.state.state()).toMatchObject({ step: 'out', problem: 'expired' });
    over = false;
    // The computer is trusted, so no code is asked for.
    await account.signIn(ADDRESS, PASSWORD);
    expect(account.state.state().step).toBe('in');
  });

  it('keeps sessions alive via /validate and silent trusted SRP re-auth in a secure keyring', async () => {
    const keep = memory(true);
    const report = vi.fn();
    const server = createMockAppleServer(SERVER);
    let mode: 'ok' | 'validate-recovers' | 'fmip-450-needs-srp' | 'trust-expired' = 'ok';
    let validateCalls = 0;
    let srpInits = 0;
    const fetchFn: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/signin/init')) srpInits += 1;
      if (url.includes('ckdatabasews')) {
        if (mode === 'validate-recovers') return Response.json({}, { status: 421 });
        if (mode === 'fmip-450-needs-srp' || mode === 'trust-expired')
          return Response.json({}, { status: 450 });
        return Response.json({ fine: true }, { status: 200 });
      }
      if (url.endsWith('/setup/ws/1/validate')) {
        validateCalls += 1;
        if (mode === 'validate-recovers') {
          mode = 'ok';
          return Response.json(
            { dsInfo: { dsid: '987654321', fullName: 'Pat Doe' }, webservices: { ckdatabasews: { url: 'https://p42-ckdatabasews.icloud.com' } } },
            { status: 200, headers: { 'Set-Cookie': 'X-APPLE-WEBAUTH-TOKEN=rotated-cookie; Path=/' } },
          );
        }
        return Response.json({}, { status: 421 });
      }
      if (url.endsWith('/setup/ws/1/accountLogin')) {
        if (mode === 'fmip-450-needs-srp') {
          const body = JSON.parse(String(init?.body ?? '{}')) as { dsWebAuthToken?: string };
          // Old dsWebAuthToken fails; fresh token from silent SRP succeeds.
          if (body.dsWebAuthToken === 'verified-ds-web-auth') {
            return Response.json({}, { status: 421 });
          }
          mode = 'ok';
        }
        if (mode === 'trust-expired') return Response.json({}, { status: 421 });
      }
      if (url.includes('/signin/complete') && mode === 'trust-expired') {
        return new Response(JSON.stringify({ authType: 'hsa2' }), {
          status: 409,
          headers: { 'X-Apple-ID-Session-Id': 'sess-2fa-002', scnt: 'scnt-001' },
        });
      }
      return server(input, init);
    };

    const account = new AppleAccount(keep, report, { fetchFn, srpCooldownMs: 0 });
    const stop = account.start();
    try {
      await settled(account);
      await account.signIn(ADDRESS, PASSWORD);
      await account.enter('654321');
      expect(account.state.state()).toMatchObject({
        step: 'in',
        savedCredentials: true,
        secureKeyring: true,
      });

      // Tier 1: /validate refreshes rotated cookies without SRP or logout.
      mode = 'validate-recovers';
      expect(await account.ask('ckdatabasews', '/x')).toEqual({ fine: true });
      expect(validateCalls).toBe(1);
      expect(srpInits).toBe(1);
      expect(keep.text).toContain('rotated-cookie');

      // Tier 3: when /validate & old dsWebAuthToken fail on 450, silent SRP + trustToken recovers with zero 2FA!
      mode = 'fmip-450-needs-srp';
      expect(await account.ask('ckdatabasews', '/x')).toEqual({ fine: true });
      expect(srpInits).toBe(2);
      expect(account.state.state().step).toBe('in');

      // Hard trust-token expiry jumps directly to 2FA code step without asking for password again.
      mode = 'trust-expired';
      await expect(account.ask('ckdatabasews', '/x')).rejects.toMatchObject({ problem: 'expired' });
      expect(account.state.state().step).toBe('code');

      // Sign-out wipes credentials completely from the keyring.
      await account.signOut();
      expect(keep.text).toBeNull();
    } finally {
      stop();
    }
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

    const note = {
      recordName: 'note-1',
      recordType: 'Note',
      fields: {
        TitleEncrypted: { value: bytesToBase64(enc.encode('Trip Plan')) },
        Folder: { value: { recordName: 'folder-travel' } },
        ModificationDate: { value: 1_700_000_000_000 },
        IsPinned: { value: 1 },
      },
    };
    const folder = {
      recordName: 'folder-travel',
      recordType: 'Folder',
      fields: { TitleEncrypted: { value: bytesToBase64(enc.encode('Travel')) } },
    };
    const gone = { ...note, recordName: 'note-2', fields: { Deleted: { value: 1 } } };
    const TextDataEncrypted = { value: bytesToBase64(compressed) };
    const account = new AppleAccount(memory(), vi.fn());
    const ask = vi.spyOn(account, 'ask').mockImplementation((_service, path, body) => {
      if (path.endsWith('/records/lookup'))
        return Promise.resolve({
          records: [{ ...note, fields: { ...note.fields, TextDataEncrypted } }],
        });
      const folders = JSON.stringify(body).includes('desiredRecordTypes":["Folder"]');
      return Promise.resolve({ zones: [{ records: folders ? [folder] : [note, gone] }] });
    });
    const { all, changed } = await appleNotes(account, new Map());
    expect([...all]).toEqual(['note-1']);
    expect(changed).toMatchObject([{ folder: 'Travel', pinned: true, edited: 1_700_000_000_000 }]);
    expect(changed[0]?.markdown).toContain('- [x] Passport');
    ask.mockClear();
    const again = await appleNotes(account, new Map([['note-1', 1_700_000_000_000]]));
    expect(again.changed).toEqual([]);
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
