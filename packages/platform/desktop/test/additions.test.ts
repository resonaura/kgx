/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import * as desktop from '../src/index.js';
import { createKeyringEntry, createMemoryKeyring } from '../src/keyring.js';
import { acquireProcessOwner } from '../src/owner.js';

let directory = '';
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

describe('acquireProcessOwner', () => {
  const posix = process.platform === 'win32' ? 'linux' : process.platform;
  // Simulated kernel lock: one holder per lock file descriptor path.
  const held = new Set<number>();
  const lockFileDescriptor = (fd: number) => {
    if (held.size > 0) return false;
    held.add(fd);
    return true;
  };

  it('locks instance.lock by default and a named lock file when asked', async () => {
    directory = await mkdtemp(join(tmpdir(), 'kgx-owner-'));
    const owner = await acquireProcessOwner(directory, { platform: posix, lockFileDescriptor });
    await expect(
      acquireProcessOwner(directory, { platform: posix, lockFileDescriptor }),
    ).rejects.toThrow('Another process already owns this state directory.');
    await owner.close();
    held.clear();
    const legacy = await acquireProcessOwner(directory, {
      platform: posix,
      lockName: 'hub-session.lock',
      lockFileDescriptor,
    });
    await legacy.close();
    held.clear();
    expect((await readdir(directory)).sort()).toEqual(['hub-session.lock', 'instance.lock']);
  });
});

describe('keyring', () => {
  it('keeps secrets per service and account in the memory keyring', async () => {
    const open = createMemoryKeyring();
    const a = await open('kgx-test', 'session');
    const b = await open('kgx-test', 'other');
    await a.setPassword('s3cret');
    expect(await a.getPassword()).toBe('s3cret');
    expect(await b.getPassword()).toBeNull();
    expect(await (await open('kgx-test', 'session')).getPassword()).toBe('s3cret');
    expect(await a.deleteCredential()).toBe(true);
    expect(await a.deleteCredential()).toBe(false);
  });

  it('refuses an empty service or account before touching the OS keyring', async () => {
    await expect(createKeyringEntry('', 'session')).rejects.toThrow(
      'need a service and an account',
    );
    await expect(createKeyringEntry('kgx-test', '')).rejects.toThrow(
      'need a service and an account',
    );
  });
});

describe('entry point', () => {
  it('exports the desktop services', () => {
    for (const name of [
      'NativeClipboard',
      'NativeMenuService',
      'acquireProcessOwner',
      'createKeyringEntry',
      'installMacQuit',
      'promptOpenPaths',
      'promptSaveFilePath',
    ]) {
      expect(typeof Reflect.get(desktop, name), name).toBe('function');
    }
  });
});
