/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createConnection } from 'node:net';
import { fields, number, text } from '../bus.js';

/** The socket of Sway: the word, the length and the kind of a message, then JSON. */
const MAGIC = Buffer.from('i3-ipc');
const HEAD = MAGIC.length + 8;
const COMMAND = 0;
const SUBSCRIBE = 2;
const OUTPUTS = 3;
/** Set in the kind of what nobody asked for. */
const EVENT = 0x8000_0000;
/** More than any answer has, so that a socket of something else does not fill the memory. */
const LONGEST = 1 << 24;

export interface SwayMode {
  readonly width: number;
  readonly height: number;
  /** In thousandths of a hertz. */
  readonly refresh: number;
}

export interface SwayOutput {
  /** Its socket, such as `DP-1`. */
  readonly name: string;
  /** The same wherever it is plugged in. */
  readonly identity: string;
  readonly title: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  /** `normal`, `90`, `flipped-90` and so on. */
  readonly transform: string;
  readonly mode?: SwayMode;
  readonly modes: readonly SwayMode[];
}

export interface Sway {
  readonly outputs: () => Promise<readonly SwayOutput[]>;
  /** Fails with the words of Sway when it refuses one of the commands. */
  readonly run: (command: string) => Promise<void>;
  readonly close: () => void;
}

const modeOf = (value: unknown): SwayMode | undefined => {
  const mode = fields(value);
  const [width, height, refresh] = [mode.width, mode.height, mode.refresh].map(number);
  return width && height ? { width, height, refresh: refresh ?? 0 } : undefined;
};

/** The displays that are on, each part of what came checked. */
export function readOutputs(value: unknown): readonly SwayOutput[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((one: unknown): SwayOutput[] => {
    const output = fields(one);
    const rect = fields(output.rect);
    const name = text(output.name);
    // It becomes a part of commands.
    if (output.active !== true || !/^[\w.-]{1,64}$/.test(name)) return [];
    const [width, height] = [number(rect.width), number(rect.height)];
    if (width <= 0 || height <= 0) return [];
    const known = [output.make, output.model, output.serial]
      .map(text)
      .filter((part) => part !== '' && part !== 'Unknown');
    const mode = modeOf(output.current_mode);
    return [
      {
        name,
        identity: known.length > 1 ? known.join(' ') : name,
        title: text(output.model) === 'Unknown' ? '' : text(output.model),
        x: number(rect.x),
        y: number(rect.y),
        width,
        height,
        scale: number(output.scale) > 0 ? number(output.scale) : 1,
        transform: text(output.transform) || 'normal',
        ...(mode ? { mode } : {}),
        modes: Array.isArray(output.modes)
          ? output.modes.flatMap((each) => modeOf(each) ?? [])
          : [],
      },
    ];
  });
}

/** Speaks with the Sway that this session runs on. `changed` comes when its displays change. */
export async function openSway(
  path: string,
  changed: () => void,
  report: (message: string) => void,
): Promise<Sway> {
  const socket = createConnection(path);
  const waiting: { done: (value: unknown) => void; fail: (error: Error) => void }[] = [];
  let left = Buffer.alloc(0);
  let over: Error | undefined;
  const end = (error: Error): void => {
    if (over) return;
    over = error;
    socket.destroy();
    for (const { fail } of waiting.splice(0)) fail(error);
  };
  const take = (kind: number, body: Buffer): void => {
    // The number of the event is that of the displays: nothing else was asked for.
    if (kind >= EVENT) return changed();
    const next = waiting.shift();
    try {
      next?.done(JSON.parse(body.toString('utf8')));
    } catch (error) {
      next?.fail(new Error(`Sway: ${String(error)}`));
    }
  };
  socket.on('data', (chunk: Buffer) => {
    left = Buffer.concat([left, chunk]);
    while (left.length >= HEAD && !over) {
      const length = left.readUInt32LE(MAGIC.length);
      if (!left.subarray(0, MAGIC.length).equals(MAGIC) || length > LONGEST)
        return end(new Error('This is not the socket of Sway.'));
      if (left.length < HEAD + length) return;
      const kind = left.readUInt32LE(MAGIC.length + 4);
      const body = left.subarray(HEAD, HEAD + length);
      left = left.subarray(HEAD + length);
      take(kind, body);
    }
  });
  socket.on('error', end);
  socket.on('close', () => {
    if (!over) report('Sway has gone away');
    end(new Error('Sway has gone away'));
  });
  const ask = (kind: number, body: string): Promise<unknown> =>
    new Promise((done, fail) => {
      if (over) return fail(over);
      waiting.push({ done, fail });
      const written = Buffer.from(body);
      const head = Buffer.alloc(HEAD);
      MAGIC.copy(head);
      head.writeUInt32LE(written.length, MAGIC.length);
      head.writeUInt32LE(kind, MAGIC.length + 4);
      socket.write(Buffer.concat([head, written]));
    });

  await ask(SUBSCRIBE, '["output"]');
  return {
    outputs: async () => readOutputs(await ask(OUTPUTS, '')),
    run: async (command) => {
      const answers = await ask(COMMAND, command);
      const refused = (Array.isArray(answers) ? answers : [])
        .map(fields)
        .find(({ success }) => success !== true);
      if (refused) throw new Error(`Sway: ${text(refused.error) || 'it refused'}`);
    },
    close: () => end(new Error('Closed')),
  };
}
