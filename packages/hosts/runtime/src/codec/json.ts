/* SPDX-License-Identifier: Apache-2.0. */
// JSON for debugging and for hosts without MessagePack. Bytes travel as `{"$bytes": base64}`.
import type { Value } from '../protocol.js';
import { isRecord, isValue } from '../validate.js';
import { isBytes } from '../data.js';
import { toValue } from '../values.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = new Map([...ALPHABET].map((char, index) => [char, index]));

function base64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += ALPHABET[n >> 18] ?? '';
    out += ALPHABET[(n >> 12) & 63] ?? '';
    out += b === undefined ? '=' : (ALPHABET[(n >> 6) & 63] ?? '');
    out += c === undefined ? '=' : (ALPHABET[n & 63] ?? '');
  }
  return out;
}

function unbase64(text: string): Uint8Array {
  const clean = text.replace(/=+$/, '');
  if (clean.length % 4 === 1 || /[^A-Za-z0-9+/]/.test(clean)) throw new Error('JSON: bad base64');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let at = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n =
      ((LOOKUP.get(clean[i] ?? '') ?? 0) << 18) |
      ((LOOKUP.get(clean[i + 1] ?? '') ?? 0) << 12) |
      ((LOOKUP.get(clean[i + 2] ?? '') ?? 0) << 6) |
      (LOOKUP.get(clean[i + 3] ?? '') ?? 0);
    out[at++] = n >> 16;
    if (i + 2 < clean.length) out[at++] = (n >> 8) & 255;
    if (i + 3 < clean.length) out[at++] = n & 255;
  }
  return out.slice(0, at);
}

/** Project binary tags before stringify can invoke Buffer/custom typed-array toJSON hooks. */
function jsonData(value: Value): Value {
  if (isBytes(value)) return { $bytes: base64(value) };
  if (Array.isArray(value)) return value.map(jsonData);
  if (value !== null && typeof value === 'object') {
    const record: Record<string, Value> = Object.create(null);
    for (const [key, item] of Object.entries(value)) record[key] = jsonData(item);
    return record;
  }
  return value;
}

/** `value` as JSON text. */
export function encodeJson(value: unknown): string {
  const data = toValue(value);
  if (data === undefined) throw new Error('JSON: not protocol data');
  return JSON.stringify(jsonData(data));
}

/** The value in JSON `text`, with `{"$bytes": …}` turned back into bytes. */
export function decodeJson(text: string): Value {
  const value: unknown = JSON.parse(text, (_key, item: unknown) => {
    if (isRecord(item) && typeof item.$bytes === 'string' && Object.keys(item).length === 1)
      return unbase64(item.$bytes);
    return item;
  });
  if (!isValue(value)) throw new Error('JSON: not protocol data');
  return value;
}
