/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readPdfObjects } from './file.js';
import {
  getField,
  isDict,
  isName,
  isRef,
  isStream,
  latin1,
  nameOf,
  type PdfDict,
  type PdfName,
  type PdfValue,
} from './objects.js';
import { ascii, packPdf } from './say.js';

/*
 * The protection of PDF 2.0 (ISO 32000-2, 7.6): AES with a key of 256 bits, which the password
 * opens. Older kinds are only read, by the reader that draws the pages.
 */

const name = (value: string): PdfName => ({ kind: 'name', name: value });
const dict = (entries: Readonly<Record<string, PdfValue>>): PdfDict => ({ kind: 'dict', entries });
const join = (...parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};
const NONE = new Uint8Array(0);
const ZERO = new Uint8Array(16);
const random = (size: number): Uint8Array<ArrayBuffer> =>
  crypto.getRandomValues(new Uint8Array(size));
const keyOf = (bytes: Uint8Array): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', join(bytes), 'AES-CBC', false, ['encrypt', 'decrypt']);

async function seal(key: CryptoKey, iv: Uint8Array, bytes: Uint8Array): Promise<Uint8Array> {
  const done = await crypto.subtle.encrypt({ name: 'AES-CBC', iv: join(iv) }, key, join(bytes));
  return new Uint8Array(done);
}
/** Without the padding: the bytes fill their blocks. */
const sealWhole = async (key: CryptoKey, iv: Uint8Array, bytes: Uint8Array): Promise<Uint8Array> =>
  (await seal(key, iv, bytes)).subarray(0, bytes.length);

async function openWhole(key: CryptoKey, iv: Uint8Array, bytes: Uint8Array): Promise<Uint8Array> {
  // The cipher here always wants padding, so it gets a block of nothing else.
  const padding = await seal(key, bytes.subarray(-16), NONE);
  const algorithm = { name: 'AES-CBC', iv: join(iv) };
  return new Uint8Array(await crypto.subtle.decrypt(algorithm, key, join(bytes, padding)));
}

const passwordBytes = (password: string): Uint8Array =>
  new TextEncoder().encode(password.normalize('NFKC')).subarray(0, 127);

const SHA = ['SHA-256', 'SHA-384', 'SHA-512'] as const;
async function digest(kind: (typeof SHA)[number], bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest(kind, join(bytes)));
}

/** Algorithm 2.B: slow on purpose, for those who guess. */
async function hardened(
  password: Uint8Array,
  salt: Uint8Array,
  user: Uint8Array,
  revision: number,
): Promise<Uint8Array> {
  let key = await digest('SHA-256', join(password, salt, user));
  if (revision < 6) return key;
  for (let round = 0, last = 0; round < 64 || last > round - 32; round += 1) {
    const once = join(password, key, user);
    const many = join(...Array.from({ length: 64 }, () => once));
    const mixed = await sealWhole(await keyOf(key.subarray(0, 16)), key.subarray(16, 32), many);
    const rest = mixed.subarray(0, 16).reduce((sum, byte) => sum + byte, 0) % 3;
    key = await digest(SHA[rest] ?? 'SHA-256', mixed);
    last = mixed.at(-1) ?? 0;
  }
  return key.subarray(0, 32);
}

type Change = (bytes: Uint8Array) => Promise<Uint8Array>;

/** The value with its words and its streams changed, and its numbers and names as they were. */
async function changed(value: PdfValue, change: Change): Promise<PdfValue> {
  if (typeof value === 'string') return latin1(await change(ascii(value)));
  if (value === null || typeof value !== 'object' || isName(value) || isRef(value)) return value;
  if (isStream(value)) {
    const inside = await changed(value.dict, change);
    return isDict(inside)
      ? { kind: 'stream', dict: inside, bytes: await change(value.bytes) }
      : value;
  }
  if (isDict(value)) {
    const entries: Record<string, PdfValue> = {};
    for (const [key, one] of Object.entries(value.entries))
      entries[key] = await changed(one, change);
    return dict(entries);
  }
  const parts: PdfValue[] = [];
  for (const one of value) parts.push(await changed(one, change));
  return parts;
}

/** Protects a file: without the password nobody can open it. */
export async function lockPdf(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  const { objects, trailer } = await readPdfObjects(bytes);
  const secret = passwordBytes(password);
  const fileKey = random(32);
  const key = await keyOf(fileKey);
  const [userCheck, userSalt, ownerCheck, ownerSalt] = [random(8), random(8), random(8), random(8)];
  const user = join(await hardened(secret, userCheck, NONE, 6), userCheck, userSalt);
  const owner = join(await hardened(secret, ownerCheck, user, 6), ownerCheck, ownerSalt);
  const wrapped = async (salt: Uint8Array, by: Uint8Array): Promise<string> =>
    latin1(await sealWhole(await keyOf(await hardened(secret, salt, by, 6)), ZERO, fileKey));
  // Everything is allowed to whom it opens for; the letters say that the key was the right one.
  const rights = join(ascii('\xfc\xff\xff\xff\xff\xff\xff\xffTadb'), random(4));

  const sealed = new Map<number, PdfValue>();
  for (const [id, value] of objects)
    sealed.set(
      id,
      await changed(value, async (plain) => {
        const iv = random(16);
        return join(iv, await seal(key, iv, plain));
      }),
    );
  const at = Math.max(0, ...objects.keys()) + 1;
  sealed.set(
    at,
    dict({
      Filter: name('Standard'),
      V: 5,
      R: 6,
      Length: 256,
      P: -4,
      U: latin1(user),
      UE: await wrapped(userSalt, NONE),
      O: latin1(owner),
      OE: await wrapped(ownerSalt, user),
      Perms: latin1(await sealWhole(key, ZERO, rights)),
      CF: dict({
        StdCF: dict({ AuthEvent: name('DocOpen'), CFM: name('AESV3'), Length: 32 }),
      }),
      StmF: name('StdCF'),
      StrF: name('StdCF'),
    }),
  );
  const id = latin1(random(16));
  return packPdf(
    sealed,
    dict({ ...trailer, Encrypt: { kind: 'ref', ref: at, gen: 0 }, ID: [id, id] }),
  );
}

/**
 * The file as it was before it was protected. Null when the password is not that of the owner,
 * or the protection is of an older kind: then it can at most be read.
 */
export async function unlockPdf(bytes: Uint8Array, password: string): Promise<Uint8Array | null> {
  const { objects, trailer, deref } = await readPdfObjects(bytes);
  const rules = deref(trailer['Encrypt']);
  if (!isDict(rules)) return null;
  const revision = deref(getField(rules, 'R'));
  const filters = deref(getField(rules, 'CF'));
  const filter = isDict(filters) ? deref(getField(filters, 'StdCF')) : undefined;
  if (typeof revision !== 'number' || revision < 5 || !isDict(filter)) return null;
  if (nameOf(deref(getField(filter, 'CFM'))) !== 'AESV3') return null;
  if (['StmF', 'StrF'].some((part) => nameOf(deref(getField(rules, part))) !== 'StdCF'))
    return null;
  const read = (part: string): Uint8Array => {
    const value = deref(getField(rules, part));
    return typeof value === 'string' ? ascii(value) : NONE;
  };
  const [owner, wrapped, user] = [read('O'), read('OE'), read('U').subarray(0, 48)];
  if (owner.length < 48 || wrapped.length < 32 || user.length < 48) return null;
  const secret = passwordBytes(password);
  const check = await hardened(secret, owner.subarray(32, 40), user, revision);
  if (!check.every((byte, at) => byte === owner[at])) return null;
  const opener = await keyOf(await hardened(secret, owner.subarray(40, 48), user, revision));
  const key = await keyOf(await openWhole(opener, ZERO, wrapped.subarray(0, 32)));

  const encrypt = trailer['Encrypt'];
  const plain = new Map<number, PdfValue>();
  for (const [id, value] of objects) {
    if (isRef(encrypt) && encrypt.ref === id) continue;
    // The table of a packed file is not protected, and is written anew.
    if (isStream(value) && nameOf(getField(value.dict, 'Type')) === 'XRef') continue;
    plain.set(
      id,
      await changed(value, async (sealed) => {
        if (sealed.length < 32) return NONE;
        const algorithm = { name: 'AES-CBC', iv: join(sealed.subarray(0, 16)) };
        const body = join(sealed.subarray(16));
        return new Uint8Array(await crypto.subtle.decrypt(algorithm, key, body));
      }),
    );
  }
  const { Encrypt: _rules, ...rest } = trailer;
  return packPdf(plain, dict(rest));
}
