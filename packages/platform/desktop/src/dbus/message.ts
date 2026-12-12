/* SPDX-License-Identifier: Apache-2.0. */

import { Reader, Variant, Writer } from './wire.js';

// A D-Bus message: a fixed header, header fields, padding to 8 and the body
// (dbus-specification, "Message Format").

export type MessageKind = 'call' | 'return' | 'error' | 'signal';

export interface Message {
  readonly kind: MessageKind;
  readonly serial: number;
  readonly flags?: number;
  readonly path?: string;
  readonly interface?: string;
  readonly member?: string;
  readonly errorName?: string;
  readonly replySerial?: number;
  readonly destination?: string;
  readonly sender?: string;
  readonly signature?: string;
  readonly body?: readonly unknown[];
}

/** The caller wants no reply. */
export const NO_REPLY_EXPECTED = 0x1;

/** Messages larger than this close the connection; the specification allows 128 MiB. */
export const MAX_MESSAGE = 16 * 1024 * 1024;

const KINDS: readonly MessageKind[] = ['call', 'return', 'error', 'signal'];

const FIELDS = [
  ['path', 1, 'o'],
  ['interface', 2, 's'],
  ['member', 3, 's'],
  ['errorName', 4, 's'],
  ['replySerial', 5, 'u'],
  ['destination', 6, 's'],
  ['sender', 7, 's'],
  ['signature', 8, 'g'],
] as const;

const REQUIRED: Readonly<Record<MessageKind, readonly (keyof Message)[]>> = {
  call: ['path', 'member'],
  return: ['replySerial'],
  error: ['errorName', 'replySerial'],
  signal: ['path', 'interface', 'member'],
};

function missing(message: Message): string | undefined {
  return REQUIRED[message.kind].find((field) => message[field] === undefined);
}

function isField(value: unknown): value is [number, Variant] {
  return Array.isArray(value) && typeof value[0] === 'number' && value[1] instanceof Variant;
}

export function encodeMessage(message: Message): Uint8Array {
  const absent = missing(message);
  if (absent) throw new TypeError(`A ${message.kind} message needs its ${absent}.`);
  const signature = message.signature ?? '';
  const body = new Writer().write(signature, message.body ?? []).bytes();
  const fields: [number, Variant][] = [];
  for (const [name, code, type] of FIELDS) {
    const value = name === 'signature' ? signature || undefined : message[name];
    if (value !== undefined) fields.push([code, new Variant(type, value)]);
  }
  const header = new Writer().write('yyyyuua(yv)', [
    0x6c,
    KINDS.indexOf(message.kind) + 1,
    message.flags ?? 0,
    1,
    body.length,
    message.serial,
    fields,
  ]);
  header.align(8);
  const bytes = new Uint8Array(header.length + body.length);
  bytes.set(header.bytes());
  bytes.set(body, header.length);
  if (bytes.length > MAX_MESSAGE) throw new RangeError('Message too large.');
  return bytes;
}

/**
 * Reads the first message in `bytes`: `undefined` while it is incomplete, `message` undefined
 * for a kind this client does not know, which the specification says to ignore.
 */
export function decodeMessage(bytes: Uint8Array): { message?: Message; size: number } | undefined {
  if (bytes.length < 16) return undefined;
  const little = bytes[0] === 0x6c;
  if (!little && bytes[0] !== 0x42) throw new RangeError('Unknown byte order.');
  if (bytes[3] !== 1) throw new RangeError('Unknown protocol version.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const bodyLength = view.getUint32(4, little);
  const serial = view.getUint32(8, little);
  const fieldsLength = view.getUint32(12, little);
  const bodyStart = Math.ceil((16 + fieldsLength) / 8) * 8;
  const size = bodyStart + bodyLength;
  if (size > MAX_MESSAGE) throw new RangeError('Message too large.');
  if (bytes.length < size) return undefined;
  if (serial === 0) throw new RangeError('Message without a serial.');
  const whole = bytes.subarray(0, size);
  const [rawFields] = new Reader(whole, little, 12, 16 + fieldsLength).read('a(yv)');
  const kind = KINDS[(bytes[1] ?? 0) - 1];
  if (!kind) return { size };
  const fields = new Map<string, unknown>();
  for (const field of Array.isArray(rawFields) ? rawFields.filter(isField) : []) {
    const known = FIELDS.find(([, code]) => code === field[0]);
    if (!known) continue;
    if (field[1].signature !== known[2]) throw new RangeError(`Header field ${known[0]} mistyped.`);
    fields.set(known[0], field[1].value);
  }
  const text = (name: string): string | undefined => {
    const value = fields.get(name);
    return typeof value === 'string' ? value : undefined;
  };
  const replySerial = fields.get('replySerial');
  const signature = text('signature') ?? '';
  if (bodyLength > 0 && !signature) throw new RangeError('A body without a signature.');
  const reader = new Reader(whole, little, bodyStart, size);
  const body = reader.read(signature);
  if (reader.offset !== size) throw new RangeError('Body longer than its signature.');
  const message: Message = {
    kind,
    serial,
    flags: bytes[2] ?? 0,
    path: text('path'),
    interface: text('interface'),
    member: text('member'),
    errorName: text('errorName'),
    replySerial: typeof replySerial === 'number' ? replySerial : undefined,
    destination: text('destination'),
    sender: text('sender'),
    signature,
    body,
  };
  const absent = missing(message);
  if (absent) throw new RangeError(`A ${kind} message without its ${absent}.`);
  return { message, size };
}
