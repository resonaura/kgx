/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

interface FakeOutput {
  name: string;
  make: string;
  model: string;
  serial: string;
  active: boolean;
  scale: number;
  transform: string;
  rect: { x: number; y: number; width: number; height: number };
  current_mode: { width: number; height: number; refresh: number };
  modes: { width: number; height: number; refresh: number }[];
}

export const output = (
  name: string,
  serial: string,
  x: number,
  [width, height]: readonly [number, number],
): FakeOutput => ({
  name,
  make: 'Yuzu Works',
  model: `Panel ${serial}`,
  serial,
  active: true,
  scale: 1,
  transform: 'normal',
  rect: { x, y: 0, width, height },
  current_mode: { width, height, refresh: 60_000 },
  modes: [
    { width, height, refresh: 60_000 },
    { width: 1280, height: 720, refresh: 59_940 },
  ],
});

const message = (kind: number, body: unknown): Buffer => {
  const written = Buffer.from(JSON.stringify(body));
  const head = Buffer.alloc(14);
  head.write('i3-ipc');
  head.writeUInt32LE(written.length, 6);
  head.writeUInt32LE(kind, 10);
  return Buffer.concat([head, written]);
};

/** Does what the commands say, as Sway does, on a socket of its own. */
export async function fakeSway(first: readonly FakeOutput[]) {
  const folder = mkdtempSync(join(tmpdir(), 'sway-'));
  const path = join(folder, 'ipc');
  const outputs = [...first];
  const commands: string[] = [];
  const sockets = new Set<Socket>();
  const refuse = { mode: false };
  const run = (command: string): { success: boolean; error?: string } => {
    commands.push(command);
    const [word, name, ...rest] = command.split(' ');
    if (word !== 'output') return { success: true };
    const found = outputs.find((each) => each.name === name);
    if (!found) return { success: false, error: 'No such output' };
    const after = (key: string, count = 1): string[] => {
      const at = rest.indexOf(key);
      return at < 0 ? [] : rest.slice(at + 1, at + 1 + count);
    };
    const [mode] = after('mode');
    if (mode) {
      if (refuse.mode) return { success: false, error: 'Bad mode' };
      const [, width, height, rate] = /^(\d+)x(\d+)@([\d.]+)Hz$/.exec(mode) ?? [];
      found.current_mode = {
        width: Number(width),
        height: Number(height),
        refresh: Math.round(Number(rate) * 1000),
      };
    }
    found.scale = Number(after('scale')[0] ?? found.scale);
    found.transform = after('transform')[0] ?? found.transform;
    const [x = found.rect.x, y = found.rect.y] = after('position', 2).map(Number);
    const { width, height } = found.current_mode;
    const sides = /90|270/.test(found.transform) ? [height, width] : [width, height];
    const [across = 0, down = 0] = sides.map((side) => Math.floor(side / found.scale));
    found.rect = { x, y, width: across, height: down };
    return { success: true };
  };
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    let left = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      left = Buffer.concat([left, chunk]);
      while (left.length >= 14 && left.length >= 14 + left.readUInt32LE(6)) {
        const end = 14 + left.readUInt32LE(6);
        const kind = left.readUInt32LE(10);
        const body = left.subarray(14, end).toString();
        left = left.subarray(end);
        if (kind === 0) socket.write(message(0, body.split('; ').map(run)));
        else if (kind === 2) socket.write(message(2, { success: true }));
        else {
          // In two pieces, as sockets may hand them on.
          const whole = message(3, outputs);
          socket.write(whole.subarray(0, 9));
          setImmediate(() => socket.write(whole.subarray(9)));
        }
      }
    });
  });
  await new Promise<void>((done) => server.listen(path, done));
  return {
    path,
    outputs,
    commands,
    refuse,
    changed: () => {
      for (const socket of sockets) socket.write(message(0x8000_0001, { change: 'unspecified' }));
    },
    stop: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise((done) => server.close(done));
      rmSync(folder, { recursive: true });
    },
  };
}
