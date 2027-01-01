/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createCipheriv,
  createDecipheriv,
  createECDH,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { message, Said } from './proto.js';

const CURVE = 'prime256v1';
const P256_SHA512 = 100;
const NEXT = 'AES_256_CBC-HMAC_SHA256';
const D2D_SALT = createHash('sha256').update('D2D').digest();
const MESSAGE_SALT = createHash('sha256').update('SecureMessage').digest();
const TYPE = { init: 2, answer: 3, finish: 4 } as const;
const HMAC_SHA256 = 1;
const AES_256_CBC = 2;
const DEVICE_TO_DEVICE = 13;

const derive = (key: Uint8Array, salt: Uint8Array | string, info: Uint8Array | string): Buffer =>
  Buffer.from(hkdfSync('sha256', key, salt, info, 32));

const ukey = (type: number, data: Buffer): Buffer => message([1, type], [2, data]);
const opened = (bytes: Buffer, type: number): Said => {
  const said = new Said(bytes);
  if (said.number(1) !== type) throw new Error('The device answered something strange.');
  return said.in(2);
};

/** Large numbers have a sign there, so one that begins with a set bit gets a zero before it. */
const signed = (value: Buffer): Buffer =>
  (value[0] ?? 0) < 128 ? value : Buffer.concat([Buffer.alloc(1), value]);
const unsigned = (value: Buffer): Buffer => {
  const bare = value.length > 32 ? value.subarray(value.length - 32) : value;
  return Buffer.concat([Buffer.alloc(32 - bare.length), bare]);
};

const publicKey = (point: Buffer): Buffer =>
  message(
    [1, 1],
    [2, message([1, signed(point.subarray(1, 33))], [2, signed(point.subarray(33))])],
  );
const pointOf = (key: Buffer): Buffer => {
  const said = new Said(key);
  const point = said.in(2);
  if (said.number(1) !== 1) throw new Error('A key of an unknown kind');
  return Buffer.concat([Buffer.from([4]), unsigned(point.bytes(1)), unsigned(point.bytes(2))]);
};

export interface Secrets {
  readonly mine: { readonly cipher: Buffer; readonly sign: Buffer };
  readonly theirs: { readonly cipher: Buffer; readonly sign: Buffer };
  /** Four digits that are the same on both sides when nobody stands between. */
  readonly code: string;
}

function secretsOf(shared: Buffer, first: Buffer, second: Buffer, client: boolean): Secrets {
  const secret = createHash('sha256').update(shared).digest();
  const all = Buffer.concat([first, second]);
  const auth = derive(secret, 'UKEY2 v1 auth', all);
  const next = derive(secret, 'UKEY2 v1 next', all);
  const side = (name: string) => {
    const key = derive(next, D2D_SALT, name);
    return {
      cipher: derive(key, MESSAGE_SALT, 'ENC:2'),
      sign: derive(key, MESSAGE_SALT, 'SIG:1'),
    };
  };
  const [a, b] = [side('client'), side('server')];
  let hash = 0;
  let times = 1;
  for (const byte of auth) {
    hash = (hash + (byte > 127 ? byte - 256 : byte) * times) % 9973;
    times = (times * 31) % 9973;
  }
  return {
    mine: client ? a : b,
    theirs: client ? b : a,
    code: String(Math.abs(hash)).padStart(4, '0'),
  };
}

export interface Pipe {
  readonly write: (frame: Buffer) => void;
  readonly read: () => Promise<Buffer>;
}

/** The side that calls. It is bound to its key before it sees that of the other. */
export async function shakeAsClient({ write, read }: Pipe): Promise<Secrets> {
  const own = createECDH(CURVE);
  const finish = ukey(TYPE.finish, message([1, publicKey(own.generateKeys())]));
  const promise = createHash('sha512').update(finish).digest();
  const first = ukey(
    TYPE.init,
    message([1, 1], [2, randomBytes(32)], [3, message([1, P256_SHA512], [2, promise])], [4, NEXT]),
  );
  write(first);
  const second = await read();
  const said = opened(second, TYPE.answer);
  if (said.number(3) !== P256_SHA512) throw new Error('The device speaks another cipher.');
  const shared = own.computeSecret(pointOf(said.bytes(4)));
  write(finish);
  return secretsOf(shared, first, second, true);
}

export async function shakeAsServer({ write, read }: Pipe): Promise<Secrets> {
  const first = await read();
  const said = opened(first, TYPE.init);
  const promise = said
    .all(3)
    .find((offer) => offer.number(1) === P256_SHA512)
    ?.bytes(2);
  if (said.number(1) !== 1 || !promise || said.text(4) !== NEXT)
    throw new Error('The device speaks another cipher.');
  const own = createECDH(CURVE);
  const second = ukey(
    TYPE.answer,
    message([1, 1], [2, randomBytes(32)], [3, P256_SHA512], [4, publicKey(own.generateKeys())]),
  );
  write(second);
  const finish = await read();
  const kept = createHash('sha512').update(finish).digest();
  if (promise.length !== kept.length || !timingSafeEqual(promise, kept))
    throw new Error('The device has changed its key on the way.');
  const shared = own.computeSecret(pointOf(opened(finish, TYPE.finish).bytes(1)));
  return secretsOf(shared, first, second, false);
}

/** Every message is hidden, signed and counted, so that none can be read, changed or told again. */
export class Sealed {
  #sent = 0;
  #heard = 0;

  constructor(readonly secrets: Secrets) {}

  seal(frame: Buffer): Buffer {
    const { cipher, sign } = this.secrets.mine;
    this.#sent += 1;
    const iv = randomBytes(16);
    const hidden = createCipheriv('aes-256-cbc', cipher, iv);
    const body = Buffer.concat([
      hidden.update(message([1, frame], [2, this.#sent])),
      hidden.final(),
    ]);
    const head = message(
      [1, HMAC_SHA256],
      [2, AES_256_CBC],
      [5, iv],
      [6, message([1, DEVICE_TO_DEVICE], [2, 1])],
    );
    const both = message([1, head], [2, body]);
    return message([1, both], [2, createHmac('sha256', sign).update(both).digest()]);
  }

  open(bytes: Buffer): Buffer {
    const { cipher, sign } = this.secrets.theirs;
    const said = new Said(bytes);
    const [both, mark] = [said.bytes(1), said.bytes(2)];
    const right = createHmac('sha256', sign).update(both).digest();
    if (mark.length !== right.length || !timingSafeEqual(mark, right))
      throw new Error('A message is not from the device.');
    const parts = new Said(both);
    const shown = createDecipheriv('aes-256-cbc', cipher, parts.in(1).bytes(5));
    const inner = new Said(Buffer.concat([shown.update(parts.bytes(2)), shown.final()]));
    this.#heard += 1;
    if (inner.number(2) !== this.#heard) throw new Error('A message came twice, or one is lost.');
    return inner.bytes(1);
  }
}
