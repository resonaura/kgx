/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Socket } from 'node:net';
import { join } from 'node:path';
import type { Utterance } from '@kgx/desktop';
import type { Env } from '@kgx/yuzu-registry/node';
import { cacheFolder } from '../../apps/folders.js';

/** Where the voice listens. Only the person can reach the folder. */
export const voiceSocket = (env: Env): string =>
  env.XDG_RUNTIME_DIR
    ? join(env.XDG_RUNTIME_DIR, 'yuzuos-voice')
    : join(cacheFolder(env), 'voice.socket');

export type Ask =
  | { readonly type: 'speak'; readonly id: number; readonly what: Utterance }
  | { readonly type: 'stop' };
export type Answer = { readonly id: number; readonly heard?: boolean; readonly error?: string };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null;
const words = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;
const number = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

export function askOf(value: unknown): Ask | undefined {
  if (!isRecord(value)) return undefined;
  if (value.type === 'stop') return { type: 'stop' };
  const { type, id, what } = value;
  if (type !== 'speak' || typeof id !== 'number' || !isRecord(what)) return undefined;
  if (typeof what.text !== 'string') return undefined;
  return {
    type,
    id,
    what: {
      text: what.text,
      voice: words(what.voice),
      language: words(what.language),
      rate: number(what.rate),
      pitch: number(what.pitch),
      volume: number(what.volume),
    },
  };
}
export function answerOf(value: unknown): Answer | undefined {
  if (!isRecord(value) || typeof value.id !== 'number') return undefined;
  const { id, heard, error } = value;
  if (typeof heard === 'boolean') return { id, heard };
  return typeof error === 'string' ? { id, error } : undefined;
}

/** No text that is read aloud in one go is as long. */
const LONGEST = 1024 * 1024;

export const write = (socket: Socket, value: Ask | Answer): void =>
  void (socket.writable && socket.write(`${JSON.stringify(value)}\n`));

/** Each line is one value. */
export function read(socket: Socket, heard: (value: unknown) => void): void {
  let rest = '';
  socket.setEncoding('utf8');
  socket.on('data', (part) => {
    const lines = (rest + part.toString()).split('\n');
    rest = lines.pop() ?? '';
    if (rest.length > LONGEST) return void socket.destroy();
    for (const line of lines) {
      let value: unknown;
      try {
        value = JSON.parse(line);
      } catch {
        // Whoever writes this does not know how to talk here.
        socket.destroy();
        return;
      }
      heard(value);
    }
  });
}
