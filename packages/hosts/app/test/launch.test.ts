/* SPDX-License-Identifier: Apache-2.0. */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it, vi } from 'vitest';
import { createNativeAppHost } from '../src/native/index.js';
import type { LaunchRequest } from '../src/port/lifecycle.js';

it('queues native macOS URLs and files for the first listener and detaches on disposal', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'kgx-native-launch-'));
  try {
    const file = join(directory, 'picked file.txt');
    await writeFile(file, 'probe');
    const bridge: { receive: ((urls: string[]) => void) | null } = { receive: null };
    const onOpenUrls = vi.fn((callback: typeof bridge.receive) => {
      bridge.receive = callback;
      callback?.(['notes://early', pathToFileURL(file).href, 'other://ignored']);
    });
    const host = createNativeAppHost({
      renderer: { onOpenUrls },
      platform: { os: 'macos', engine: 'native' },
      appId: 'dev.kgx.launch-test',
      schemes: ['Notes:'],
      launch: { argv: ['notes://argument'], cwd: directory },
    });
    expect(host.launch.support).toEqual({ supported: true });
    const seen: LaunchRequest[] = [];
    const stop = host.launch.onOpen((request) => seen.push(request));
    expect(seen).toEqual([]);
    await Promise.resolve();
    expect(seen).toEqual([
      { kind: 'url', url: 'notes://argument' },
      { kind: 'url', url: 'notes://early' },
      { kind: 'file', path: file },
    ]);
    const queued = bridge.receive;
    if (!queued) throw new Error('The native launch callback was not installed.');
    queued(['notes://later', 'file://remote/nope', 'file:///does-not-exist']);
    expect(seen.at(-1)).toEqual({ kind: 'url', url: 'notes://later' });
    stop();
    queued(['notes://pending']);
    const after = vi.fn();
    host.launch.onOpen(after);
    await host.dispose();
    await Promise.resolve();
    queued(['notes://already-enqueued-native-callback']);
    expect(after).not.toHaveBeenCalled();
    expect(onOpenUrls).toHaveBeenLastCalledWith(null);
    expect(() => host.launch.onOpen(vi.fn())).toThrow('disposed');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

it('retains the unsupported reason for an older macOS renderer', () => {
  const host = createNativeAppHost({
    renderer: {},
    platform: { os: 'macos', engine: 'native' },
    appId: 'dev.kgx.old-launch-test',
  });
  expect(host.launch.support.supported).toBe(false);
  expect(() => host.launch.onOpen(vi.fn())).toThrow('onOpenUrls');
});
