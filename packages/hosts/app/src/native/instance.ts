/* SPDX-License-Identifier: Apache-2.0. */
import { randomUUID } from 'node:crypto';
import { chmod, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { connect, createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseSecondLaunch, type SecondLaunch } from '../port/lifecycle.js';

/** An exclusive lock held until closed, as `@kgx/platform-desktop`'s process owner is. */
export interface ProcessLock {
  close(): Promise<void>;
}

/** Null when another process holds the lock (`@kgx/platform-desktop`'s tryAcquireProcessOwner). */
export type TryAcquireLock = (
  directory: string,
  options: { lockName: string },
) => Promise<ProcessLock | null>;

export interface SingleInstanceOptions {
  /** A private directory per user and app; it holds the lock and the socket's address. */
  readonly directory: string;
  readonly tryAcquire: TryAcquireLock;
  /** What this launch passes to the first instance when it is not the first. */
  readonly launch: SecondLaunch;
  readonly onSecondLaunch: (launch: SecondLaunch) => void;
  /** How long a second launch waits for a starting first instance; 2 seconds by default. */
  readonly waitMs?: number;
}

const LOCK = 'instance.lock';
const ADDRESS = 'instance.address';
const MAX_MESSAGE = 64 * 1024;
const IO_TIMEOUT_MS = 5_000;
// sockaddr_un.sun_path is 104 bytes on macOS and 108 on Linux, with its terminating NUL.
const MAX_SOCKET_PATH = 100;

/**
 * One instance per user and app on the native engine. The first holds an OS file lock and
 * listens on a local socket (a named pipe on Windows) whose random address it writes into the
 * private directory; a later launch reads it, hands over its arguments, and learns to quit.
 */
export class SingleInstance {
  private claim?: Promise<boolean>;
  private lock?: ProcessLock;
  private server?: Server;
  private address?: string;
  private readonly options: SingleInstanceOptions;

  constructor(options: SingleInstanceOptions) {
    this.options = options;
  }

  requestLock(): Promise<boolean> {
    this.claim ??= this.acquire();
    return this.claim;
  }

  async dispose(): Promise<void> {
    const server = this.server;
    this.server = undefined;
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (this.lock && this.address && process.platform !== 'win32')
      await rm(this.address, { force: true });
    await this.lock?.close();
    this.lock = undefined;
  }

  private async acquire(): Promise<boolean> {
    const { directory } = this.options;
    const lock = await this.options.tryAcquire(directory, { lockName: LOCK });
    if (!lock) {
      await this.forward();
      return false;
    }
    this.lock = lock;
    try {
      await this.listen();
    } catch (error) {
      await this.dispose();
      throw error;
    }
    return true;
  }

  private async listen(): Promise<void> {
    const { directory } = this.options;
    const address = socketAddress(directory);
    // The lock is ours, so a socket file left at this path is a stale one from a crash.
    if (process.platform !== 'win32') await rm(address, { force: true });
    const server = createServer((socket) => this.receive(socket));
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(address, () => {
        server.off('error', reject);
        resolve();
      });
    });
    this.server = server;
    this.address = address;
    if (process.platform !== 'win32') await chmod(address, 0o600);
    const temporary = join(directory, `${ADDRESS}.${randomUUID()}`);
    await writeFile(temporary, JSON.stringify({ address }), { mode: 0o600 });
    await rename(temporary, join(directory, ADDRESS));
  }

  private receive(socket: Socket): void {
    socket.setTimeout(IO_TIMEOUT_MS, () => socket.destroy());
    readLine(socket)
      .then((line) => {
        const launch = parseSecondLaunch(JSON.parse(line));
        socket.end('ok\n');
        return launch;
      })
      // A malformed or oversized message only loses its own connection.
      .then(
        (launch) => this.options.onSecondLaunch(launch),
        () => socket.destroy(),
      );
  }

  /** Hands this launch to the instance holding the lock, which may still be starting. */
  private async forward(): Promise<void> {
    const deadline = Date.now() + (this.options.waitMs ?? 2_000);
    let last: unknown;
    do {
      try {
        const address = await readAddress(this.options.directory);
        await send(address, JSON.stringify(this.options.launch));
        return;
      } catch (error) {
        last = error;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    } while (Date.now() < deadline);
    throw new Error('Another instance holds the lock but did not take this launch.', {
      cause: last,
    });
  }
}

function socketAddress(directory: string): string {
  const name = `kgx-${randomUUID()}`;
  if (process.platform === 'win32') return `\\\\.\\pipe\\${name}`;
  const inside = join(directory, 'instance.sock');
  if (Buffer.byteLength(inside) <= MAX_SOCKET_PATH) return inside;
  // A long directory cannot hold the socket; use the per-user runtime or temporary directory.
  return join(process.env.XDG_RUNTIME_DIR ?? tmpdir(), `${name}.sock`);
}

async function readAddress(directory: string): Promise<string> {
  const value: unknown = JSON.parse(await readFile(join(directory, ADDRESS), 'utf8'));
  const address: unknown = value && typeof value === 'object' && Reflect.get(value, 'address');
  if (typeof address !== 'string' || !address) throw new Error('Invalid instance address.');
  return address;
}

function send(address: string, message: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const socket = connect(address);
    socket.setTimeout(IO_TIMEOUT_MS, () => socket.destroy(new Error('The instance timed out.')));
    socket.once('error', reject);
    socket.once('connect', () => socket.write(`${message}\n`));
    readLine(socket).then((line) => {
      socket.destroy();
      if (line === 'ok') resolve();
      else reject(new Error('The instance refused this launch.'));
    }, reject);
  });
}

/** The first line on a socket, bounded in size; rejects if the socket ends without one. */
function readLine(socket: Socket): Promise<string> {
  return new Promise((resolve, reject) => {
    let text = '';
    socket.setEncoding('utf8');
    const onData = (chunk: string) => {
      text += chunk;
      const end = text.indexOf('\n');
      if (end >= 0) {
        socket.off('data', onData);
        resolve(text.slice(0, end));
      } else if (text.length > MAX_MESSAGE) {
        socket.off('data', onData);
        reject(new Error('Instance message too large.'));
      }
    };
    socket.on('data', onData);
    socket.once('end', () => reject(new Error('The instance closed the connection.')));
    socket.once('error', reject);
  });
}
