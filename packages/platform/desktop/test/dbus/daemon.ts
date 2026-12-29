/* SPDX-License-Identifier: Apache-2.0. */

import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodeMessage, encodeMessage, type Message } from '../../src/dbus/message.js';

// A stand-in message bus on a Unix socket: it takes the EXTERNAL login, answers the daemon's own
// methods the client uses, and lets a test call the client and send it signals.

type Answer = Pick<Message, 'signature' | 'body'> | { error: string } | undefined;

export interface FakeBus {
  readonly path: string;
  /** The login line the client sent, without its NUL and CRLF. */
  readonly login: () => string;
  readonly received: Message[];
  /** Answers the client's calls besides Hello, to the daemon or any name; undefined stays silent. */
  daemon: (message: Message) => Answer | Promise<Answer>;
  /** Calls the client and resolves with its reply. */
  call(message: Omit<Message, 'kind' | 'serial' | 'destination'>): Promise<Message>;
  signal(message: Omit<Message, 'kind' | 'serial'>): void;
  close(): Promise<void>;
}

export async function fakeBus(): Promise<FakeBus> {
  const directory = await mkdtemp(join(tmpdir(), 'kgx-dbus-'));
  const path = join(directory, 'bus');
  let client: Socket | undefined;
  let login = '';
  let serial = 100;
  const waiting = new Map<number, (message: Message) => void>();
  const send = (message: Message) => client?.write(encodeMessage(message));
  const bus: FakeBus = {
    path,
    login: () => login,
    received: [],
    daemon: () => ({ signature: '', body: [] }),
    call: (message) =>
      new Promise((resolve) => {
        const id = ++serial;
        waiting.set(id, resolve);
        send({ ...message, kind: 'call', serial: id, sender: ':1.1', destination: ':1.7' });
      }),
    signal: (message) => send({ ...message, kind: 'signal', serial: ++serial }),
    close: async () => {
      client?.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(directory, { recursive: true, force: true });
    },
  };
  const handle = (message: Message) => {
    bus.received.push(message);
    if (message.kind === 'return' || message.kind === 'error') {
      waiting.get(message.replySerial ?? 0)?.(message);
      return;
    }
    if (message.kind !== 'call') return;
    const answer =
      message.member === 'Hello' ? { signature: 's', body: [':1.7'] } : bus.daemon(message);
    if (answer instanceof Promise)
      answer.then(
        (late) => reply(message, late),
        () => reply(message, { error: 'org.freedesktop.DBus.Error.Failed' }),
      );
    else reply(message, answer);
  };
  const reply = (message: Message, answer: Answer) => {
    if (!answer) return;
    const head = { destination: ':1.7', replySerial: message.serial, serial: ++serial };
    if ('error' in answer) {
      send({ ...head, kind: 'error', errorName: answer.error, signature: 's', body: ['refused'] });
    } else {
      send({ ...head, kind: 'return', sender: 'org.freedesktop.DBus', ...answer });
    }
  };
  const server: Server = createServer((socket) => {
    client = socket;
    let buffer = Buffer.alloc(0);
    let authenticated = false;
    socket.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (!authenticated) {
        const end = buffer.indexOf('\r\n');
        if (end < 0) return;
        const line = buffer.subarray(0, end).toString('latin1');
        buffer = buffer.subarray(end + 2);
        if (line === 'BEGIN') authenticated = true;
        else {
          login = line.replace(/^\0/, '');
          socket.write('OK 0123456789abcdef0123456789abcdef\r\n');
        }
      }
      for (let decoded = decodeMessage(buffer); decoded; decoded = decodeMessage(buffer)) {
        buffer = buffer.subarray(decoded.size);
        if (decoded.message) handle(decoded.message);
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(path, resolve));
  return bus;
}
