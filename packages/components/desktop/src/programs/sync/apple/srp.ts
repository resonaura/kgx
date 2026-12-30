/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * The mathematics of a sign-in to an Apple Account: SRP-6a over the group of 2048 bits of RFC 5054
 * with SHA-256 and without the name in `x`. The password itself never leaves this computer.
 */

/** RFC 5054 Appendix A.3 2048-bit safe prime `N` (256 bytes). */
export const SRP_N_2048 = BigInt(
  '0x' +
    'AC6BDB41324A9A9BF166DE5E1389582FAF72B6651987EE07FC3192943DB56050' +
    'A37329CBB4A099ED8193E0757767A13DD52312AB4B03310DCD7F48A9DA04FD50' +
    'E8083969EDB767B0CF6095179A163AB3661A05FBD5FAAAE82918A9962F0B93B8' +
    '55F97993EC975EEAA80D740ADBF4FF747359D041D5C33EA71D281E446B14773B' +
    'CA97B43A23FB801676BD207A436C6481F1D2B9078717461A5B9D32E688F87748' +
    '544523B524B0D57D5EA77A2775D2ECFA032CFBDBF52FB3786160279004E57AE6' +
    'AF874E7303CE53299CCC041C7BC308D82A5698F3A8D0C38271AE35F8E9DBFBB6' +
    '94B5C803D89F7AE435DE236D525F54759B65E372FCD68EF20FA7111F9E4AFF73',
);
export const SRP_G_2048 = 2n;
export const SRP_N_BYTES = 256;

const encoder = new TextEncoder();

export type AppleSrpProtocol = 's2k' | 's2k_fo';

export function bytesToBigInt(bytes: Uint8Array): bigint {
  let out = 0n;
  for (const byte of bytes) out = (out << 8n) | BigInt(byte);
  return out;
}

export function bigIntToBytes(value: bigint, length = SRP_N_BYTES): Uint8Array {
  let hex = value.toString(16);
  if (hex.length % 2 !== 0) hex = `0${hex}`;
  const raw = new Uint8Array(hex.length / 2);
  for (let i = 0; i < raw.length; i += 1) {
    raw[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  if (raw.length === length) return raw;
  if (raw.length > length) return raw.subarray(raw.length - length);
  const padded = new Uint8Array(length);
  padded.set(raw, length - raw.length);
  return padded;
}

export function modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  if (modulus === 1n) return 0n;
  let result = 1n;
  let b = ((base % modulus) + modulus) % modulus;
  let e = exponent;
  while (e > 0n) {
    if ((e & 1n) === 1n) result = (result * b) % modulus;
    e >>= 1n;
    b = (b * b) % modulus;
  }
  return result;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.trim();
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToHexLower(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

function concatBytes(...chunks: readonly Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export async function sha256(...chunks: readonly Uint8Array[]): Promise<Uint8Array> {
  const merged = concatBytes(...chunks);
  const buf = await crypto.subtle.digest('SHA-256', merged as Uint8Array<ArrayBuffer>);
  return new Uint8Array(buf);
}

/**
 * Derives Apple's GSA-SRP password key (`s2k` feeds raw SHA-256 digest bytes to PBKDF2;
 * `s2k_fo` feeds the lowercase ASCII hex string of SHA-256 to PBKDF2).
 */
export async function deriveAppleSrpPassword(
  password: string,
  salt: Uint8Array,
  iterations: number,
  protocol: AppleSrpProtocol,
): Promise<Uint8Array> {
  const digest = await sha256(encoder.encode(password));
  const keyMaterial = protocol === 's2k_fo' ? encoder.encode(bytesToHexLower(digest)) : digest;
  const imported = await crypto.subtle.importKey(
    'raw',
    keyMaterial as Uint8Array<ArrayBuffer>,
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as Uint8Array<ArrayBuffer>,
      iterations,
      hash: 'SHA-256',
    },
    imported,
    256,
  );
  return new Uint8Array(bits);
}

/**
 * Computes Apple's `no_username_in_x` private exponent `x = H(salt || H(":" || p))` and full
 * RFC 5054 SRP-6a shared key `K`, client proof `M1`, and expected server proof `M2`.
 */
export async function computeAppleSrpProofs(params: {
  readonly accountName: string;
  readonly password: string;
  readonly protocol: AppleSrpProtocol;
  readonly salt: Uint8Array;
  readonly iterations: number;
  readonly clientPrivateA: bigint;
  readonly clientPublicA: bigint;
  readonly serverPublicB: bigint;
}): Promise<{
  readonly k: bigint;
  readonly x: bigint;
  readonly K: Uint8Array;
  readonly M1: Uint8Array;
  readonly M2: Uint8Array;
}> {
  const B = params.serverPublicB % SRP_N_2048;
  if (B === 0n) throw new Error('Invalid SRP server public value B');

  const nBytes = bigIntToBytes(SRP_N_2048, SRP_N_BYTES);
  const gBytes = bigIntToBytes(SRP_G_2048, SRP_N_BYTES);
  const aBytes = bigIntToBytes(params.clientPublicA, SRP_N_BYTES);
  const bBytes = bigIntToBytes(params.serverPublicB, SRP_N_BYTES);

  const k = bytesToBigInt(await sha256(nBytes, gBytes));
  const u = bytesToBigInt(await sha256(aBytes, bBytes));
  if (u === 0n) throw new Error('Invalid SRP scrambling parameter u');

  const derivedPass = await deriveAppleSrpPassword(
    params.password,
    params.salt,
    params.iterations,
    params.protocol,
  );
  // Apple GSA `no_username_in_x`: omit username before ':' when deriving x.
  const inner = await sha256(encoder.encode(':'), derivedPass);
  const x = bytesToBigInt(await sha256(params.salt, inner));

  const v = modPow(SRP_G_2048, x, SRP_N_2048);
  const kgx = (k * v) % SRP_N_2048;
  const base = (B - kgx + SRP_N_2048) % SRP_N_2048;
  const exp = params.clientPrivateA + u * x;
  const S = modPow(base, exp, SRP_N_2048);
  const K = await sha256(bigIntToBytes(S, SRP_N_BYTES));

  const hN = await sha256(nBytes);
  const hG = await sha256(gBytes);
  const xorNg = new Uint8Array(hN.length);
  for (let i = 0; i < hN.length; i += 1) xorNg[i] = hN[i]! ^ hG[i]!;
  const hI = await sha256(encoder.encode(params.accountName));

  const M1 = await sha256(xorNg, hI, params.salt, aBytes, bBytes, K);
  const M2 = await sha256(aBytes, M1, K);
  return { k, x, K, M1, M2 };
}

/** Generates a random 256-bit SRP ephemeral keypair `(a, A = g^a mod N)`. */
export function generateSrpEphemeral(randomBytes?: Uint8Array): {
  readonly a: bigint;
  readonly A: bigint;
} {
  const buf = randomBytes ?? crypto.getRandomValues(new Uint8Array(32));
  const a = bytesToBigInt(buf) | 1n;
  const A = modPow(SRP_G_2048, a, SRP_N_2048);
  return { a, A };
}
