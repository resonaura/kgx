/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomBytes } from 'node:crypto';
import { connect, createServer, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';
import type { NearbyKind } from '@kgx/desktop';
import type { Announcer, Nearby } from '../avahi.js';
import { insidePath } from '../cpio.js';
import {
  cleanName,
  DeclinedError,
  NearbyError,
  type Desk,
  type Found,
  type Offer,
  type Outgoing,
  type Taking,
  type Way,
} from '../way.js';
import { Line, newId, STATUS, WORD } from './line.js';
import { message, type Said } from './proto.js';

const QUICK = '_FC9F5ED42C8A._tcp';
/** The usual one here, so that a rule of a firewall can name it. */
const PORT = 8772;
const CONNECT_MS = 5000;
const SIGNS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const KINDS: readonly NearbyKind[] = ['other', 'phone', 'tablet', 'computer', 'other', 'phone'];
const LAPTOP = 3;
const HIDDEN = 0x10;
const LINK = 2;
const FILES = 2000;

/** What a device tells of itself: what it is, and how it is called. */
export function infoOf(name: string): Buffer {
  const bytes = Buffer.from(name).subarray(0, 120);
  return Buffer.concat([
    Buffer.from([LAPTOP << 1]),
    randomBytes(16),
    Buffer.from([bytes.length]),
    bytes,
  ]);
}

export function readInfo(info: Buffer): { readonly name: string; readonly kind: NearbyKind } {
  const [bits = HIDDEN, length = 0] = [info[0], info[17]];
  return {
    kind: KINDS[(bits >> 1) & 7] ?? 'other',
    name: (bits & HIDDEN) === 0 ? cleanName(info.subarray(18, 18 + length).toString('utf8')) : '',
  };
}

const TYPES: Readonly<Record<string, number>> = { image: 1, video: 2, audio: 4 };

interface Coming {
  readonly path: readonly string[];
  readonly size: number;
}

const word = (link: Said): string => link.text(2);

/** Takes what a device brings. */
async function receive(socket: Socket, desk: Desk): Promise<void> {
  const gone = new AbortController();
  socket.once('close', () => gone.abort());
  const { line, info } = await Line.answer(socket);
  await line.greet();
  const introduction = (await line.wait(WORD.introduction)).in(2);
  const coming = new Map<bigint, Coming>();
  for (const file of introduction.all(1).slice(0, FILES)) {
    const path = insidePath([file.text(7), file.text(1)].filter((part) => part !== '').join('/'));
    if (path && file.number(4) >= 0) coming.set(file.big(3), { path, size: file.number(4) });
  }
  const texts = introduction.all(2).slice(0, 1);
  const link = texts.find((text) => text.number(3) === LINK);
  const who = readInfo(info);
  const offer: Offer = {
    from: { name: who.name || '?', kind: who.kind },
    files:
      coming.size > 0
        ? [...coming.values()].map(({ path, size }) => ({ name: path.join('/'), size }))
        : texts.map((text) => ({
            name: `${cleanName(word(text)) || 'Text'}.txt`,
            size: text.number(5),
          })),
    code: line.code,
  };
  if (offer.files.length === 0) return line.leave();
  const taking = await desk.offer(offer, gone.signal);
  const answer = message([1, taking ? STATUS.accept : STATUS.reject]);
  for (const text of texts) line.texts.add(text.big(4));
  await line.say(WORD.answer, 3, answer);
  if (!taking) return line.leave();
  taking.signal.addEventListener('abort', () => socket.destroy(), { once: true });
  try {
    await take(line, taking, coming, texts, link !== undefined);
    taking.done();
    await line.leave();
  } catch (error) {
    taking.failed(error instanceof Error ? error.message : String(error));
    socket.destroy();
  }
}

/** Files come one after another or mixed; each is written as its pieces come. */
async function take(
  line: Line,
  taking: Taking,
  coming: ReadonlyMap<bigint, Coming>,
  texts: readonly Said[],
  link: boolean,
): Promise<void> {
  const left = new Set([
    ...coming.keys(),
    ...(coming.size > 0 ? [] : texts.map((text) => text.big(4))),
  ]);
  const writing = new Map<
    bigint,
    { readonly put: (bytes: Buffer | null) => Promise<void>; readonly over: Promise<void> }
  >();
  const begin = ({ path, size }: Coming) => {
    /** One piece at a time: the next is only read when this one is written. */
    let give: ((bytes: Buffer | null) => void) | undefined;
    let free: (() => void) | undefined;
    let broken: unknown;
    const bytes = async function* () {
      for (;;) {
        const piece = await new Promise<Buffer | null>((resolve) => {
          give = resolve;
          free?.();
        });
        if (piece === null) return;
        yield piece;
      }
    };
    const ready = new Promise<void>((resolve) => {
      free = resolve;
    });
    let waiting = ready;
    const over = taking.file(path, bytes(), size).catch((error: unknown) => {
      broken = error;
      free?.();
      throw error;
    });
    over.catch(() => undefined);
    return {
      over,
      put: async (piece: Buffer | null) => {
        await waiting;
        if (broken !== undefined) throw broken;
        waiting = new Promise<void>((resolve) => {
          free = resolve;
        });
        give?.(piece);
      },
    };
  };
  while (left.size > 0) {
    const heard = await line.hear();
    if (heard.kind === 'over') throw new NearbyError('The device has left.');
    if (heard.kind === 'word') {
      if (heard.type === WORD.cancel) throw new NearbyError('The other person stopped it.');
      continue;
    }
    const { id, bytes, last } = heard;
    if (!left.has(id)) continue;
    const file = coming.get(id);
    if (!file) {
      const whole = (async function* () {
        yield bytes;
      })();
      await taking.file([link ? 'Link.txt' : 'Text.txt'], whole);
      left.delete(id);
      continue;
    }
    const entry = writing.get(id) ?? begin(file);
    writing.set(id, entry);
    if (bytes.length > 0) await entry.put(bytes);
    if (!last) continue;
    await entry.put(null);
    await entry.over;
    writing.delete(id);
    left.delete(id);
  }
}

async function give(socket: Socket, self: string, what: Outgoing): Promise<void> {
  const stop = (): void => void socket.destroy(new Error('It was stopped'));
  what.signal.addEventListener('abort', stop, { once: true });
  try {
    const line = await Line.call(socket, endpointId(), infoOf(self));
    what.code(line.code);
    await line.greet();
    const files = what.files.filter(({ folder }) => !folder).map((file) => ({ file, id: newId() }));
    const about = files.map(({ file, id }) => {
      const parts = file.name.split('/');
      return message(
        [1, parts.at(-1) ?? file.name],
        [2, TYPES[file.type.split('/')[0] ?? ''] ?? 0],
        [3, id],
        [4, file.size],
        [5, file.type],
        [6, newId()],
        parts.length > 1 ? [7, parts.slice(0, -1).join('/')] : null,
      );
    });
    await line.say(WORD.introduction, 2, message(...about.map((one) => [1, one] as const)));
    const status = (await line.wait(WORD.answer)).in(3).number(1);
    if (status === STATUS.reject) throw new DeclinedError();
    if (status !== STATUS.accept) throw new NearbyError('The device did not take the files.');
    what.agreed();
    let before = 0;
    for (const { file, id } of files) {
      await line.file(id, file.size, file.read(), (bytes) => what.moved(before + bytes));
      before += file.size;
    }
    // The device closes the line when it has all.
    socket.setTimeout(CONNECT_MS, () => socket.destroy());
    while ((await line.hear()).kind !== 'over');
    await line.leave();
  } finally {
    what.signal.removeEventListener('abort', stop);
    socket.destroy();
  }
}

const endpointId = (): string =>
  [...randomBytes(4)].map((byte) => SIGNS[byte % SIGNS.length]).join('');

/** Quick Share of Android, over the local network. */
export async function openQuick(desk: Desk, network: Announcer): Promise<Way> {
  let found: readonly (Found & { readonly port: number })[] = [];
  let leaveBrowse: (() => void) | undefined;
  let leaveShow: (() => Promise<void>) | undefined;
  const server = createServer((socket) => {
    socket.on('error', () => undefined);
    receive(socket, desk).catch((error: unknown) => {
      desk.report(`Quick Share: ${String(error)}`);
      socket.destroy();
    });
  });
  const listen = (port: number): Promise<void> =>
    new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '::', () => {
        server.off('error', reject);
        resolve();
      });
    });
  const read = (all: readonly Nearby[]): void => {
    const own = desk.name();
    found = all.flatMap(({ instance, address, port, facts }) => {
      const { name, kind } = readInfo(Buffer.from(facts.get('n') ?? '', 'base64url'));
      return name === '' || name === own ? [] : [{ key: instance, name, kind, address, port }];
    });
    desk.changed();
  };
  let port: number | undefined;
  return {
    way: 'quick',
    get port() {
      return port;
    },
    show: async (on) => {
      if (on === (leaveShow !== undefined)) return;
      if (!on) {
        await leaveShow?.();
        leaveShow = undefined;
        server.close();
        port = undefined;
        return;
      }
      await listen(PORT).catch(() => listen(0));
      port = (server.address() as AddressInfo).port;
      const instance = Buffer.concat([
        Buffer.from([0x23]),
        Buffer.from(endpointId()),
        Buffer.from([0xfc, 0x9f, 0x5e, 0, 0]),
      ]).toString('base64url');
      leaveShow = await network.publish(QUICK, instance, port, {
        n: infoOf(desk.name()).toString('base64url'),
      });
    },
    look: async (on) => {
      leaveBrowse?.();
      leaveBrowse = on ? await network.browse(QUICK, read) : undefined;
      if (!on) found = [];
    },
    found: () => found,
    send: async (key, what) => {
      const to = found.find((one) => one.key === key);
      if (!to) throw new NearbyError('The device is not there any more.');
      const socket = connect({ host: to.address, port: to.port });
      await new Promise<void>((resolve, reject) => {
        const late = setTimeout(() => socket.destroy(new Error('No answer')), CONNECT_MS);
        socket.once('connect', () => {
          clearTimeout(late);
          resolve();
        });
        socket.on('error', reject);
      });
      await give(socket, desk.name(), what);
    },
    stop: async () => {
      leaveBrowse?.();
      await leaveShow?.();
      server.close();
    },
  };
}
