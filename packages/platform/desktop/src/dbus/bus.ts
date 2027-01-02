/* SPDX-License-Identifier: Apache-2.0. */

import { connect as connectSocket } from 'node:net';
import type { Duplex } from 'node:stream';
import { sessionBusAddresses, type BusAddress } from './address.js';
import { decodeMessage, encodeMessage, NO_REPLY_EXPECTED, type Message } from './message.js';
import { DBusError, ObjectTree, type DBusInterface } from './objects.js';

export interface DBusCall {
  readonly destination?: string;
  readonly path: string;
  readonly interface?: string;
  readonly member: string;
  readonly signature?: string;
  readonly body?: readonly unknown[];
  /** Defaults to 25 seconds, as libdbus does. */
  readonly timeoutMs?: number;
}

export interface DBusSignal {
  readonly path: string;
  readonly interface: string;
  readonly member: string;
  readonly signature?: string;
  readonly body?: readonly unknown[];
  readonly destination?: string;
}

export interface SignalMatch {
  readonly interface: string;
  readonly member: string;
  readonly sender?: string;
  readonly path?: string;
  readonly arg0?: string;
}

type SignalListener = (body: readonly unknown[], sender: string) => void;

const DAEMON = {
  destination: 'org.freedesktop.DBus',
  path: '/org/freedesktop/DBus',
  interface: 'org.freedesktop.DBus',
};
const AUTH_TIMEOUT_MS = 10_000;
const MAX_AUTH_LINE = 1024;

function hex(text: string): string {
  return Buffer.from(text, 'utf8').toString('hex');
}

function rule(match: SignalMatch): string {
  const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
  const parts = [
    `type='signal'`,
    `interface=${quote(match.interface)}`,
    `member=${quote(match.member)}`,
  ];
  if (match.sender) parts.push(`sender=${quote(match.sender)}`);
  if (match.path) parts.push(`path=${quote(match.path)}`);
  if (match.arg0 !== undefined) parts.push(`arg0=${quote(match.arg0)}`);
  return parts.join(',');
}

/** Logs in with EXTERNAL (the peer's Unix user) and returns bytes that followed the reply. */
function authenticate(socket: Duplex, uid: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let received = Buffer.alloc(0);
    const finish = (error?: Error, rest?: Buffer) => {
      clearTimeout(timer);
      socket.off('data', onData);
      socket.off('error', finish);
      socket.off('close', onClose);
      if (error) reject(error);
      else resolve(rest ?? Buffer.alloc(0));
    };
    const onClose = () => finish(new Error('The bus closed the connection while logging in.'));
    const onData = (chunk: Buffer) => {
      received = Buffer.concat([received, chunk]);
      const end = received.indexOf('\r\n');
      if (end < 0) {
        if (received.length > MAX_AUTH_LINE)
          finish(new Error('The bus sent an overlong login reply.'));
        return;
      }
      const line = received.subarray(0, end).toString('latin1');
      if (!line.startsWith('OK ')) {
        finish(new Error(`The bus refused the login (${line.split(' ')[0] ?? 'no reply'}).`));
        return;
      }
      socket.write('BEGIN\r\n');
      finish(undefined, received.subarray(end + 2));
    };
    const timer = setTimeout(
      () => finish(new Error('The bus did not answer the login.')),
      AUTH_TIMEOUT_MS,
    );
    socket.on('data', onData);
    socket.once('error', finish);
    socket.once('close', onClose);
    socket.write(
      Buffer.concat([Buffer.from([0]), Buffer.from(`AUTH EXTERNAL ${hex(String(uid))}\r\n`)]),
    );
  });
}

function open(address: BusAddress): Promise<Duplex> {
  return new Promise((resolve, reject) => {
    const socket = connectSocket({
      path: address.kind === 'abstract' ? `\0${address.path}` : address.path,
    });
    socket.once('connect', () => {
      socket.off('error', reject);
      resolve(socket);
    });
    socket.once('error', reject);
  });
}

/** A client connection to a message bus: calls, signals, and objects it exports. */
export class DBusConnection {
  readonly #socket: Duplex;
  readonly #objects = new ObjectTree();
  readonly #pending = new Map<
    number,
    {
      resolve(body: unknown[]): void;
      reject(error: Error): void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  readonly #signals = new Set<{ match: SignalMatch; listener: SignalListener }>();
  readonly #closeListeners = new Set<(error?: Error) => void>();
  #buffer = new Uint8Array(0);
  #serial = 0;
  #name = '';
  #closed = false;

  private constructor(socket: Duplex) {
    this.#socket = socket;
    socket.on('data', (chunk: Buffer) => this.#receive(chunk));
    socket.on('error', (error: Error) => this.#shutdown(error));
    socket.on('close', () => this.#shutdown());
  }

  /** Logs in over `socket` and says Hello to the bus. */
  static async connect(socket: Duplex, uid: number): Promise<DBusConnection> {
    const rest = await authenticate(socket, uid);
    const connection = new DBusConnection(socket);
    if (rest.length) connection.#receive(rest);
    try {
      const [name] = await connection.call({ ...DAEMON, member: 'Hello' });
      if (typeof name !== 'string') throw new Error('The bus gave no unique name.');
      connection.#name = name;
      return connection;
    } catch (error) {
      connection.close();
      throw error;
    }
  }

  /** The session bus of the current user. Linux and other Unix systems only. */
  static async session(env: NodeJS.ProcessEnv = process.env): Promise<DBusConnection> {
    const uid = process.getuid?.();
    if (uid === undefined) throw new Error('A D-Bus session needs a Unix user.');
    const addresses = sessionBusAddresses(env);
    if (!addresses.length) throw new Error('No D-Bus session bus address.');
    let failure: unknown;
    for (const address of addresses) {
      try {
        return await DBusConnection.connect(await open(address), uid);
      } catch (error) {
        failure = error;
      }
    }
    throw failure instanceof Error ? failure : new Error('No D-Bus session bus answered.');
  }

  /** This connection's unique name, such as `:1.42`. */
  get name(): string {
    return this.#name;
  }

  get closed(): boolean {
    return this.#closed;
  }

  call(call: DBusCall): Promise<unknown[]> {
    if (this.#closed) return Promise.reject(new Error('The bus connection is closed.'));
    const serial = this.#nextSerial();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(serial);
        reject(new DBusError('org.freedesktop.DBus.Error.NoReply', `${call.member} got no reply.`));
      }, call.timeoutMs ?? 25_000);
      this.#pending.set(serial, { resolve, reject, timer });
      try {
        this.#send({ ...call, kind: 'call', serial });
      } catch (error) {
        clearTimeout(timer);
        this.#pending.delete(serial);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  emit(signal: DBusSignal): void {
    if (this.#closed) throw new Error('The bus connection is closed.');
    this.#send({ ...signal, kind: 'signal', serial: this.#nextSerial() });
  }

  /** Answers calls to `path` on `face`; the returned function stops answering. */
  export(path: string, face: DBusInterface): () => void {
    return this.#objects.export(path, face);
  }

  /** Asks the bus for signals matching `match`; the returned function stops them. */
  async subscribe(match: SignalMatch, listener: SignalListener): Promise<() => Promise<void>> {
    const entry = { match, listener };
    this.#signals.add(entry);
    try {
      await this.call({ ...DAEMON, member: 'AddMatch', signature: 's', body: [rule(match)] });
    } catch (error) {
      this.#signals.delete(entry);
      throw error;
    }
    return async () => {
      if (!this.#signals.delete(entry) || this.#closed) return;
      await this.call({ ...DAEMON, member: 'RemoveMatch', signature: 's', body: [rule(match)] });
    };
  }

  /** Whether some connection owns the well-known `name`. */
  async hasOwner(name: string): Promise<boolean> {
    const [owned] = await this.call({
      ...DAEMON,
      member: 'NameHasOwner',
      signature: 's',
      body: [name],
    });
    return owned === true;
  }

  /** True when `name` is owned or can be D-Bus-activated on demand (e.g. UPower at boot). */
  async ensureService(name: string): Promise<boolean> {
    if (await this.hasOwner(name)) return true;
    try {
      const [result] = await this.call({
        ...DAEMON,
        member: 'StartServiceByName',
        signature: 'su',
        body: [name, 0],
      });
      return result === 1 || result === 2;
    } catch {
      return false;
    }
  }

  /** Asks for a well-known name without queueing; true when this connection now owns it. */
  async requestName(name: string): Promise<boolean> {
    const [result] = await this.call({
      ...DAEMON,
      member: 'RequestName',
      signature: 'su',
      body: [name, 4],
    });
    return result === 1 || result === 4;
  }

  onClose(listener: (error?: Error) => void): () => void {
    this.#closeListeners.add(listener);
    return () => this.#closeListeners.delete(listener);
  }

  close(): void {
    this.#socket.end();
    this.#shutdown();
  }

  #nextSerial(): number {
    this.#serial = this.#serial >= 0xffff_ffff ? 1 : this.#serial + 1;
    return this.#serial;
  }

  #send(message: Message): void {
    this.#socket.write(encodeMessage(message));
  }

  #receive(chunk: Uint8Array): void {
    if (this.#closed) return;
    const joined = new Uint8Array(this.#buffer.length + chunk.length);
    joined.set(this.#buffer);
    joined.set(chunk, this.#buffer.length);
    this.#buffer = joined;
    try {
      for (
        let decoded = decodeMessage(this.#buffer);
        decoded;
        decoded = decodeMessage(this.#buffer)
      ) {
        this.#buffer = this.#buffer.slice(decoded.size);
        if (decoded.message) this.#dispatch(decoded.message);
      }
    } catch (error) {
      this.#socket.destroy();
      this.#shutdown(error instanceof Error ? error : new Error(String(error)));
    }
  }

  #dispatch(message: Message): void {
    if (message.kind === 'return' || message.kind === 'error') {
      const pending = this.#pending.get(message.replySerial ?? 0);
      if (!pending) return;
      this.#pending.delete(message.replySerial ?? 0);
      clearTimeout(pending.timer);
      const body = [...(message.body ?? [])];
      if (message.kind === 'return') pending.resolve(body);
      else
        pending.reject(
          new DBusError(
            message.errorName ?? 'org.freedesktop.DBus.Error.Failed',
            String(body[0] ?? message.errorName),
          ),
        );
    } else if (message.kind === 'signal') {
      for (const { match, listener } of this.#signals) {
        if (!matches(match, message)) continue;
        try {
          listener(message.body ?? [], message.sender ?? '');
        } catch (error) {
          // A listener's fault is the program's, as with EventEmitter: report it, keep reading.
          queueMicrotask(() => {
            throw error;
          });
        }
      }
    } else {
      void this.#answer(message);
    }
  }

  async #answer(message: Message): Promise<void> {
    const wanted = ((message.flags ?? 0) & NO_REPLY_EXPECTED) === 0;
    const reply = { destination: message.sender, replySerial: message.serial };
    let answer: Message;
    try {
      const result = await this.#objects.handle(message);
      answer = {
        ...reply,
        kind: 'return',
        serial: 0,
        signature: result.signature,
        body: result.body,
      };
      encodeMessage(answer);
    } catch (error) {
      const known = error instanceof DBusError;
      answer = {
        ...reply,
        kind: 'error',
        serial: 0,
        errorName: known ? error.type : 'org.freedesktop.DBus.Error.Failed',
        signature: 's',
        body: [error instanceof Error ? error.message : String(error)],
      };
    }
    if (wanted && !this.#closed) this.#send({ ...answer, serial: this.#nextSerial() });
  }

  #shutdown(error?: Error): void {
    if (this.#closed) return;
    this.#closed = true;
    const reason = error
      ? new Error(`The bus connection closed: ${error.message}`, { cause: error })
      : new Error('The bus connection closed.');
    for (const pending of this.#pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(reason);
    }
    this.#pending.clear();
    for (const listener of this.#closeListeners) listener(error);
  }
}

function matches(match: SignalMatch, message: Message): boolean {
  return (
    match.interface === message.interface &&
    match.member === message.member &&
    (match.path === undefined || match.path === message.path) &&
    (match.sender === undefined || match.sender === message.sender) &&
    (match.arg0 === undefined || match.arg0 === message.body?.[0])
  );
}
