/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { acquireProcessOwner, tryAcquireProcessOwner } from '../src/owner.js';

it.skipIf(process.platform !== 'darwin' && process.platform !== 'linux')(
  'fences a second KazumiGX session owner until the first descriptor is released',
  async () => {
    const directory = await mkdtemp(join(tmpdir(), 'haus-kazumigx-owner-'));
    try {
      const owner = await acquireProcessOwner(directory);
      try {
        await expect(acquireProcessOwner(directory)).rejects.toThrow(
          'already owns this state directory',
        );
      } finally {
        await owner.close();
      }
      const next = await acquireProcessOwner(directory);
      await next.close();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
);

it.skipIf(process.platform !== 'darwin' && process.platform !== 'linux')(
  'reports a held lock as null instead of throwing',
  async () => {
    const directory = await mkdtemp(join(tmpdir(), 'kgx-owner-try-'));
    try {
      const owner = await tryAcquireProcessOwner(directory, { lockName: 'instance.lock' });
      expect(owner).not.toBeNull();
      expect(await tryAcquireProcessOwner(directory, { lockName: 'instance.lock' })).toBeNull();
      await owner?.close();
      const next = await tryAcquireProcessOwner(directory, { lockName: 'instance.lock' });
      expect(next).not.toBeNull();
      await next?.close();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
);

it('enforces single-owner fencing and releases handles cleanly on Windows', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'haus-kazumigx-win-owner-'));
  let locked = false;
  let closedFd: number | undefined;
  const lockFileDescriptor = (fd: number, platform: NodeJS.Platform) => {
    expect(platform).toBe('win32');
    if (locked) {
      closedFd = fd;
      return false;
    }
    locked = true;
    return true;
  };
  try {
    const owner = await acquireProcessOwner(directory, {
      platform: 'win32',
      lockFileDescriptor,
    });
    await expect(
      acquireProcessOwner(directory, { platform: 'win32', lockFileDescriptor }),
    ).rejects.toThrow('Another process already owns this state directory.');
    expect(closedFd).toBeTypeOf('number');
    await owner.close();
    locked = false;
    const next = await acquireProcessOwner(directory, { platform: 'win32', lockFileDescriptor });
    await next.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

it('rejects unsupported operating systems cleanly', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'haus-kazumigx-unsupported-owner-'));
  try {
    await expect(acquireProcessOwner(directory, { platform: 'freebsd' })).rejects.toThrow(
      'only supported on macOS, Windows, and Linux',
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
