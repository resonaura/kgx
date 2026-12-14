/* SPDX-License-Identifier: Apache-2.0. */
// Turning what components and services hand back into data the protocol carries.
import type { Value } from './protocol.js';
import { isRecord, isBytes } from './data.js';

const MAX_DEPTH = 64;

/**
 * `value` as data, or undefined when it is not data: a function, an event object, a class
 * instance, a cycle or a non-finite number. `undefined` becomes null; undefined fields go.
 */
export function toValue(value: unknown, depth = 0): Value | undefined {
  if (depth > MAX_DEPTH) return undefined;
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (isBytes(value)) return value instanceof Uint8Array ? value : new Uint8Array(value);
  if (Array.isArray(value)) {
    const items: Value[] = [];
    for (const item of value) {
      const data = toValue(item, depth + 1);
      if (data === undefined) return undefined;
      items.push(data);
    }
    return items;
  }
  if (!isRecord(value)) return undefined;
  const record: Record<string, Value> = Object.create(null);
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    const data = toValue(item, depth + 1);
    if (data === undefined) return undefined;
    record[key] = data;
  }
  return record;
}

/**
 * A callback's arguments as data, with the ones that are not data left out: the catalogue
 * omits event objects from a payload the same way, so the rest line up with its fields.
 */
export function toValues(args: readonly unknown[]): Value[] {
  const values: Value[] = [];
  for (const arg of args) {
    const data = toValue(arg);
    if (data !== undefined) values.push(data);
  }
  return values;
}
