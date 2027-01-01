/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomBytes } from 'node:crypto';
import type { Socket } from 'node:net';
import { Feed } from '../feed.js';
import { Sealed, shakeAsClient, shakeAsServer, type Pipe } from './cipher.js';
import { message, Said } from './proto.js';

const LARGEST = 5 * 1024 * 1024;
const ALIVE_MS = 10_000;
/** The kinds of frames of the lower layer. */
const FRAME = { request: 1, answer: 2, payload: 3, alive: 5, leave: 6 } as const;
/** The kinds of what people mean, inside of them. */
export const WORD = { introduction: 1, answer: 2, pairKey: 3, pairResult: 4, cancel: 6 } as const;
export const STATUS = { accept: 1, reject: 2 } as const;
const BYTES = 1;
const FILE = 2;
const LAST = 1;
const LINUX = 100;
const UNABLE = 3;
export const PIECE = 512 * 1024;

const frame = (type: number, field: number, body: Buffer): Buffer =>
  message([1, 1], [2, message([1, type], [field, body])]);
/** A name for something that is sent. Zero names nothing. */
export const newId = (): bigint => (randomBytes(8).readBigInt64BE() >> 1n) | 1n;

/** A piece of a file: whose, where in it, and whether it is the last. */
export interface Piece {
  readonly id: bigint;
  readonly bytes: Buffer;
  readonly last: boolean;
}

export type Heard =
  | { readonly kind: 'word'; readonly type: number; readonly said: Said }
  | ({ readonly kind: 'piece' } & Piece)
  | { readonly kind: 'over' };

/** The line to one device: greeted, bound to its key, and from then on hidden from all others. */
export class Line {
  readonly #sealed: Sealed;
  readonly #feed: Feed;
  readonly #alive: ReturnType<typeof setInterval>;
  readonly #words = new Map<bigint, Buffer[]>();

  private constructor(
    readonly socket: Socket,
    feed: Feed,
    sealed: Sealed,
  ) {
    this.#feed = feed;
    this.#sealed = sealed;
    this.#alive = setInterval(() => this.#write(frame(FRAME.alive, 6, message())), ALIVE_MS);
    socket.once('close', () => clearInterval(this.#alive));
  }

  get code(): string {
    return this.#sealed.secrets.code;
  }

  static #pipe(socket: Socket): Pipe & { readonly feed: Feed } {
    const feed = new Feed(socket);
    return {
      feed,
      write: (bytes) => {
        const head = Buffer.alloc(4);
        head.writeUInt32BE(bytes.length);
        socket.write(Buffer.concat([head, bytes]));
      },
      read: async () => {
        const length = (await feed.take(4)).readUInt32BE();
        if (length > LARGEST) throw new Error('The device sends too much at once.');
        return Buffer.from(await feed.take(length));
      },
    };
  }

  static readonly #agree = frame(
    FRAME.answer,
    3,
    message([1, 0], [3, STATUS.accept], [4, message([1, LINUX])]),
  );

  static async #agreed(read: () => Promise<Buffer>): Promise<void> {
    const said = new Said(await read()).in(2);
    if (said.number(1) !== FRAME.answer || said.in(3).number(3) !== STATUS.accept)
      throw new Error('The device does not want to speak.');
  }

  static async call(socket: Socket, id: string, info: Buffer): Promise<Line> {
    const pipe = Line.#pipe(socket);
    const WIFI = 5;
    pipe.write(
      frame(
        FRAME.request,
        2,
        message([1, id], [2, info], [4, randomBytes(4).readUInt16BE()], [5, WIFI], [6, info]),
      ),
    );
    const secrets = await shakeAsClient(pipe);
    pipe.write(Line.#agree);
    await Line.#agreed(pipe.read);
    return new Line(socket, pipe.feed, new Sealed(secrets));
  }

  /** Gives also what the device tells of itself. */
  static async answer(socket: Socket): Promise<{ readonly line: Line; readonly info: Buffer }> {
    const pipe = Line.#pipe(socket);
    const said = new Said(await pipe.read()).in(2);
    if (said.number(1) !== FRAME.request) throw new Error('This is no device that shares.');
    const info = said.in(2).bytes(6);
    const secrets = await shakeAsServer(pipe);
    pipe.write(Line.#agree);
    await Line.#agreed(pipe.read);
    return { line: new Line(socket, pipe.feed, new Sealed(secrets)), info };
  }

  /** Whether the line takes more at once. */
  #write(bytes: Buffer): boolean {
    if (this.socket.destroyed) return true;
    const hidden = this.#sealed.seal(bytes);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(hidden.length);
    return this.socket.write(Buffer.concat([head, hidden]));
  }

  async #push(bytes: Buffer): Promise<void> {
    if (this.#write(bytes)) return;
    await new Promise<void>((resolve, reject) => {
      const free = (): void => {
        this.socket.off('close', gone);
        resolve();
      };
      const gone = (): void => {
        this.socket.off('drain', free);
        reject(new Error('The device has left.'));
      };
      this.socket.once('drain', free);
      this.socket.once('close', gone);
    });
  }

  async #payload(
    { id, type, total }: { readonly id: bigint; readonly type: number; readonly total: number },
    offset: number,
    bytes: Uint8Array,
    last: boolean,
  ): Promise<void> {
    await this.#push(
      frame(
        FRAME.payload,
        4,
        message(
          [1, 1],
          [2, message([1, id], [2, type], [3, total])],
          [3, message([1, last ? LAST : 0], [2, offset], [3, bytes])],
        ),
      ),
    );
  }

  /** Says a word: whole in the first frame, and its end in one of its own, as Android does. */
  async say(type: number, field: number, body: Buffer): Promise<void> {
    const bytes = message([1, 1], [2, message([1, type], [field, body])]);
    const what = { id: newId(), type: BYTES, total: bytes.length };
    await this.#payload(what, 0, bytes, false);
    await this.#payload(what, bytes.length, Buffer.alloc(0), true);
  }

  async file(
    id: bigint,
    total: number,
    bytes: AsyncIterable<Uint8Array>,
    moved: (bytes: number) => void,
  ): Promise<void> {
    const what = { id, type: FILE, total };
    let offset = 0;
    for await (const large of bytes)
      for (let at = 0; at < large.length; at += PIECE) {
        const piece = large.subarray(at, at + PIECE);
        if (offset + piece.length > total)
          throw new Error('The file has changed while it was sent');
        await this.#payload(what, offset, piece, false);
        offset += piece.length;
        moved(offset);
      }
    if (offset !== total) throw new Error('The file has changed while it was sent');
    await this.#payload(what, offset, Buffer.alloc(0), true);
  }

  /** The next thing the device says. What only keeps the line open is answered here. */
  async hear(): Promise<Heard> {
    for (;;) {
      if (await this.#feed.ended()) return { kind: 'over' };
      const length = (await this.#feed.take(4)).readUInt32BE();
      if (length > LARGEST) throw new Error('The device sends too much at once.');
      const said = new Said(this.#sealed.open(await this.#feed.take(length))).in(2);
      const type = said.number(1);
      if (type === FRAME.leave) return { kind: 'over' };
      if (type !== FRAME.payload) continue;
      const payload = said.in(4);
      if (payload.number(1) !== 1) return { kind: 'over' };
      const [head, chunk] = [payload.in(2), payload.in(3)];
      const [id, last] = [head.big(1), (chunk.number(1) & LAST) !== 0];
      if (head.number(2) === FILE) return { kind: 'piece', id, bytes: chunk.bytes(3), last };
      if (head.number(2) !== BYTES || head.number(3) > LARGEST) continue;
      const parts = this.#words.get(id) ?? [];
      parts.push(chunk.bytes(3));
      if (!last) {
        if (this.#words.size > 64 || parts.reduce((sum, part) => sum + part.length, 0) > LARGEST)
          throw new Error('The device sends too much at once.');
        this.#words.set(id, parts);
        continue;
      }
      this.#words.delete(id);
      const whole = Buffer.concat(parts);
      // A text or a link comes by the same way as words, but has a name that was told before.
      if (this.texts.has(id)) return { kind: 'piece', id, bytes: whole, last };
      const word = new Said(whole).in(2);
      return { kind: 'word', type: word.number(1), said: word };
    }
  }

  /** What was told to come as a text. */
  readonly texts = new Set<bigint>();

  /** Waits for one kind of word and passes the others by. */
  async wait(type: number): Promise<Said> {
    for (;;) {
      const heard = await this.hear();
      if (heard.kind === 'over') throw new Error('The device has left.');
      if (heard.kind === 'word' && heard.type === type) return heard.said;
      if (heard.kind === 'word' && heard.type === WORD.cancel)
        throw new Error('The other person stopped it.');
    }
  }

  /** Neither side has an account that the other knows, and they say so. */
  async greet(): Promise<void> {
    await this.say(WORD.pairKey, 4, message([1, randomBytes(72)], [2, randomBytes(6)]));
    await this.wait(WORD.pairKey);
    await this.say(WORD.pairResult, 5, message([1, UNABLE]));
    await this.wait(WORD.pairResult);
  }

  /** Says goodbye, and lets what was said go out first. */
  async leave(): Promise<void> {
    if (this.socket.destroyed) return;
    this.#write(frame(FRAME.leave, 7, message()));
    await new Promise<void>((resolve) => this.socket.end(() => resolve()));
  }
}
