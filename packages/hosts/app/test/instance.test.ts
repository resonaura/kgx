/* SPDX-License-Identifier: Apache-2.0. */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { tryAcquireProcessOwner } from '@kgx/platform-desktop';
import { SingleInstance, type SingleInstanceOptions } from '../src/native/instance.js';
import type { SecondLaunch } from '../src/port/lifecycle.js';

// flock and LockFileEx come from koffi; the engine CI runs this on macOS and Linux.
const posix = process.platform === 'darwin' || process.platform === 'linux';
let directory: string;
const instances: SingleInstance[] = [];

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'kgx-instance-'));
});
afterEach(async () => {
  for (const instance of instances.splice(0)) await instance.dispose();
  await rm(directory, { recursive: true, force: true });
});

function instance(options: Partial<SingleInstanceOptions> = {}) {
  const created = new SingleInstance({
    directory,
    tryAcquire: tryAcquireProcessOwner,
    launch: { argv: [], cwd: '/' },
    onSecondLaunch: () => {},
    ...options,
  });
  instances.push(created);
  return created;
}

it.skipIf(!posix)('lets one instance hold the lock and hands it later launches', async () => {
  const received: SecondLaunch[] = [];
  const first = instance({ onSecondLaunch: (launch) => received.push(launch) });
  expect(await first.requestLock()).toBe(true);
  expect(await first.requestLock()).toBe(true);
  // A second open file description cannot take the flock either, as in another process.
  const second = instance({ launch: { argv: ['notes://x', 'a b.txt'], cwd: '/work' } });
  expect(await second.requestLock()).toBe(false);
  expect(received).toEqual([{ argv: ['notes://x', 'a b.txt'], cwd: '/work' }]);
  const address: unknown = JSON.parse(await readFile(join(directory, 'instance.address'), 'utf8'));
  expect(address).toEqual({ address: expect.any(String) });
});

it.skipIf(!posix)('drops malformed and oversized messages without stopping', async () => {
  const received = vi.fn();
  const first = instance({ onSecondLaunch: received });
  await first.requestLock();
  const { address } = JSON.parse(await readFile(join(directory, 'instance.address'), 'utf8'));
  for (const message of ['not json\n', '{"argv":[1],"cwd":"/"}\n', 'x'.repeat(70_000)]) {
    await new Promise<void>((resolve) => {
      const socket = connect(address, () => socket.write(message));
      socket.on('close', () => resolve());
      socket.on('error', () => resolve());
    });
  }
  expect(received).not.toHaveBeenCalled();
  expect(await instance({ launch: { argv: ['ok'], cwd: '/' } }).requestLock()).toBe(false);
  expect(received).toHaveBeenCalledWith({ argv: ['ok'], cwd: '/' });
});

it.skipIf(!posix)('keeps the socket short when the directory path is long', async () => {
  const deep = join(directory, 'a'.repeat(60), 'b'.repeat(60));
  const received = vi.fn();
  const first = instance({ directory: deep, onSecondLaunch: received });
  expect(await first.requestLock()).toBe(true);
  const { address } = JSON.parse(await readFile(join(deep, 'instance.address'), 'utf8'));
  expect(Buffer.byteLength(address)).toBeLessThanOrEqual(100);
  expect(await instance({ directory: deep }).requestLock()).toBe(false);
  expect(received).toHaveBeenCalledTimes(1);
});

it('waits for a first instance that is still starting, then gives up', async () => {
  let held = true;
  const lock = vi.fn(async () => (held ? null : { close: async () => {} }));
  const late = instance({ tryAcquire: lock, waitMs: 200 });
  await expect(late.requestLock()).rejects.toThrow('did not take this launch');
  held = false;
  expect(await instance({ tryAcquire: lock }).requestLock()).toBe(true);
});

it.skipIf(!posix)('reaches a first instance that starts listening while it waits', async () => {
  const received = vi.fn();
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  // The first instance holds the lock but is slow to open its socket.
  const first = instance({
    onSecondLaunch: received,
    tryAcquire: async (dir, options) => {
      const owner = await tryAcquireProcessOwner(dir, options);
      await gate;
      return owner;
    },
  });
  const claim = first.requestLock();
  await new Promise((resolve) => setTimeout(resolve, 20));
  const second = instance({ launch: { argv: ['late'], cwd: '/' } }).requestLock();
  await new Promise((resolve) => setTimeout(resolve, 100));
  release?.();
  expect(await claim).toBe(true);
  expect(await second).toBe(false);
  expect(received).toHaveBeenCalledWith({ argv: ['late'], cwd: '/' });
});
