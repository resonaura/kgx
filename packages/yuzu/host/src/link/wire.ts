/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { encodeFrame, FrameDecoder } from '@kgx/runtime/frame';
import type { Plain } from '../port/services.js';

/** The version of what a shell and a program say to each other. */
export const LINK_VERSION = 1;
/** Files never go over the socket, so nothing here is long. */
export const LONGEST_FRAME = 1024 * 1024;

/** What a program may ask of its shell. */
export const CALLS = [
  'settings.get',
  'settings.set',
  'menu.set',
  'dock.badge',
  'dock.progress',
  'ipc.send',
  'ipc.listen',
  'registry.list',
  'registry.open',
  'registry.remove',
  'associations.typeOf',
  'associations.appsFor',
  'associations.choose',
  'desktop.change',
  'desktop.key',
  'search.found',
] as const;
export type CallName = (typeof CALLS)[number];

/** What a shell tells a program unasked. */
export const EVENTS = [
  'settings',
  'menu',
  'message',
  'registry',
  /** The settings of the desktop: its colours, icons and the like. */
  'desktop',
  /** The person opens the program again, perhaps with files. */
  'open',
  /** Something is sought: a number for the answer, and the query. */
  'search',
  /** The person quits the program. */
  'quit',
] as const;
export type EventName = (typeof EVENTS)[number];

export type ToShell =
  | { readonly type: 'hello'; readonly version: number; readonly token: string }
  | {
      readonly type: 'call';
      readonly id: number;
      readonly name: CallName;
      readonly args: readonly Plain[];
    };

export type ToProgram =
  | { readonly type: 'welcome'; readonly app: string; readonly desktop: Plain }
  | { readonly type: 'done'; readonly id: number; readonly value?: Plain }
  | { readonly type: 'failed'; readonly id: number; readonly message: string }
  | { readonly type: 'event'; readonly name: EventName; readonly data: Plain };

/** Thrown for what the other side may not say. The connection ends with it. */
export class LinkError extends Error {
  override readonly name = 'LinkError';
}

type Fields = { readonly [key: string]: unknown };
export const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  !(value instanceof Uint8Array);

export function isPlain(value: unknown): value is Plain {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isPlain);
  return isFields(value) && Object.values(value).every(isPlain);
}

function fieldsOf(value: unknown): Fields {
  if (!isFields(value)) throw new LinkError('A message has to be a table.');
  return value;
}
function numberOf(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new LinkError('A number is missing in a message.');
  return value;
}
function textOf(value: unknown): string {
  if (typeof value !== 'string') throw new LinkError('A text is missing in a message.');
  return value;
}
function plainOf(value: unknown): Plain {
  if (!isPlain(value)) throw new LinkError('A message holds what cannot be sent.');
  return value;
}
function oneOf<Name extends string>(names: readonly Name[], value: unknown): Name {
  const name = names.find((item) => item === value);
  if (name === undefined) throw new LinkError(`Nothing here is called ${JSON.stringify(value)}.`);
  return name;
}

export function toShell(value: unknown): ToShell {
  const fields = fieldsOf(value);
  if (fields.type === 'hello')
    return { type: 'hello', version: numberOf(fields.version), token: textOf(fields.token) };
  if (fields.type !== 'call' || !Array.isArray(fields.args))
    throw new LinkError('A program sent what is no message.');
  return {
    type: 'call',
    id: numberOf(fields.id),
    name: oneOf(CALLS, fields.name),
    args: fields.args.map(plainOf),
  };
}

export function toProgram(value: unknown): ToProgram {
  const fields = fieldsOf(value);
  switch (fields.type) {
    case 'welcome':
      return { type: 'welcome', app: textOf(fields.app), desktop: plainOf(fields.desktop) };
    case 'done':
      return {
        type: 'done',
        id: numberOf(fields.id),
        ...(fields.value === undefined ? {} : { value: plainOf(fields.value) }),
      };
    case 'failed':
      return { type: 'failed', id: numberOf(fields.id), message: textOf(fields.message) };
    case 'event':
      return { type: 'event', name: oneOf(EVENTS, fields.name), data: plainOf(fields.data) };
    default:
      throw new LinkError('A shell sent what is no message.');
  }
}

export const encode = (message: ToShell | ToProgram): Uint8Array =>
  encodeFrame(message, LONGEST_FRAME);

/** Cuts what comes into messages, each of them checked. */
export function reader<Message>(
  read: (value: unknown) => Message,
  receive: (message: Message) => void,
): (chunk: Uint8Array | string) => void {
  const decoder = new FrameDecoder((value) => receive(read(value)), LONGEST_FRAME);
  return (chunk) => {
    // Only a socket with an encoding gives texts, and these have none.
    if (typeof chunk === 'string') throw new LinkError('Bytes have to come here.');
    decoder.push(chunk);
  };
}
