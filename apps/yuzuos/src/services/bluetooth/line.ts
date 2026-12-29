/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';

/** What a line is opened to: packets of L2CAP by their number, or a stream of RFCOMM. */
export interface LineTarget {
  readonly kind: 'l2cap' | 'rfcomm';
  readonly address: string;
  readonly port: number;
}

export interface LineEvents {
  readonly open: () => void;
  readonly data: (bytes: Uint8Array) => void;
  /** Once, when the device or the program is gone. */
  readonly close: (error?: Error) => void;
}

export interface Line {
  readonly send: (bytes: Uint8Array) => void;
  readonly close: () => void;
}

export type OpenLine = (target: LineTarget, events: LineEvents) => Line;

/** A message as `radio/line.c` takes it: its length in two bytes, and its bytes. */
export function framed(bytes: Uint8Array): Uint8Array {
  if (bytes.length > 0xffff) throw new RangeError('The message is too long for the line');
  const whole = new Uint8Array(bytes.length + 2);
  new DataView(whole.buffer).setUint16(0, bytes.length);
  whole.set(bytes, 2);
  return whole;
}

/** Puts messages together from the pieces that a pipe gives. */
export function createReader(take: (message: Uint8Array) => void): (piece: Uint8Array) => void {
  let held = new Uint8Array();
  return (piece) => {
    const all = new Uint8Array(held.length + piece.length);
    all.set(held);
    all.set(piece, held.length);
    let at = 0;
    while (all.length - at >= 2) {
      const length = ((all[at] ?? 0) << 8) | (all[at + 1] ?? 0);
      if (all.length - at - 2 < length) break;
      take(all.slice(at + 2, at + 2 + length));
      at += 2 + length;
    }
    held = all.slice(at);
  };
}

export interface LineProcess {
  readonly stdin: Writable;
  readonly stdout: Readable;
  readonly stderr: Readable;
  readonly kill: () => unknown;
  readonly on: (event: 'error' | 'close', listener: (cause: unknown) => void) => unknown;
}

const start =
  (program: string) =>
  ({ kind, address, port }: LineTarget): LineProcess =>
    spawn(program, [kind, address, String(port)], { stdio: ['pipe', 'pipe', 'pipe'] });

/** Lines by the small program that comes with the system. */
export function linesBy(
  program: string,
  launch: (target: LineTarget) => LineProcess = start(program),
): OpenLine {
  return (target, { open, data, close }) => {
    const child = launch(target);
    let over = false;
    let opened = false;
    let said = '';
    const end = (error?: Error): void => {
      if (over) return;
      over = true;
      close(error);
    };
    child.stdout.on(
      'data',
      createReader((message) => {
        if (over) return;
        if (message.length > 0) data(message);
        else if (!opened) {
          opened = true;
          open();
        }
      }),
    );
    child.stderr.on('data', (text: Uint8Array) => {
      said = `${said}${Buffer.from(text).toString('utf8')}`.slice(-500);
    });
    // The program may end before it has read all; its end is what is told.
    child.stdin.on('error', () => undefined);
    child.on('error', (error) => end(error instanceof Error ? error : new Error(String(error))));
    child.on('close', (code) =>
      end(code === 0 || code === null ? undefined : new Error(said.trim() || `Ended with ${code}`)),
    );
    return {
      send: (bytes) => {
        if (!over) child.stdin.write(framed(bytes));
      },
      close: () => {
        end();
        child.kill();
      },
    };
  };
}
