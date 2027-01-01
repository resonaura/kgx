/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NearbyWay } from '@kgx/desktop';
import { expect, it, vi } from 'vitest';
import { gather } from '../../src/services/nearby/files.js';
import { openNearby } from '../../src/services/nearby/manager.js';
import { openSaver } from '../../src/services/nearby/save.js';
import { blocks } from '../../src/services/nearby/wall.js';
import { NearbyError, type Desk, type Way } from '../../src/services/nearby/way.js';

const folder = (): string => mkdtempSync(join(tmpdir(), 'kgx-nearby-'));
async function* bytes(text: string) {
  yield Buffer.from(text);
}

function manager(kept: string | null = null) {
  const desks: Partial<Record<NearbyWay, Desk>> = {};
  const fake = (way: NearbyWay, address?: string) => {
    const made = {
      way,
      show: vi.fn(async () => undefined),
      look: vi.fn(async () => undefined),
      found: () => [{ key: `${way}-key`, name: 'Phone', kind: 'phone' as const, address }],
      send: vi.fn<Way['send']>(async (_key, { agreed }) => agreed()),
      stop: vi.fn(async () => undefined),
    };
    return {
      made,
      open: async (desk: Desk) => {
        desks[way] = desk;
        return made;
      },
    };
  };
  const air = fake('air', '10.1.1.7');
  const local = fake('localsend', '10.1.1.7');
  const save = vi.fn();
  const into = folder();
  const { port, stop, resetDiscovery } = openNearby({
    store: { load: () => kept, save },
    computer: 'Yuzu Air',
    folder: into,
    gather: (paths) => gather(paths, async () => 'text/plain'),
    ways: {
      air: air.open,
      localsend: local.open,
      quick: async () => {
        throw new NearbyError('No network.');
      },
      bluetooth: fake('bluetooth').open,
    },
    openLink: vi.fn(),
    askCode: async () => null,
    blocked: async () => true,
    report: vi.fn(),
  });
  return { port, stop, resetDiscovery, air, local, save, into, desks };
}

it('is hidden at first, and shows one device once however it is reached', async () => {
  const { port, stop, air } = manager();
  expect(air.made.show).not.toHaveBeenCalled();
  const rest = port.look();
  await vi.waitFor(() => expect(port.state().looking).toBe(true));
  expect(port.state().peers).toEqual([
    { id: 'at:10.1.1.7', name: 'Phone', kind: 'phone', ways: ['air', 'localsend'] },
    { id: 'bluetooth:bluetooth-key', name: 'Phone', kind: 'phone', ways: ['bluetooth'] },
  ]);
  expect(port.state().missing).toEqual({ quick: 'No network.' });
  expect(air.made.show).toHaveBeenLastCalledWith(false);
  rest();
  await vi.waitFor(() => expect(port.state().looking).toBe(false));
  await stop();
});

it('sends by the best way, and says how it went', async () => {
  const { port, stop, air, into } = manager();
  port.look();
  await vi.waitFor(() => expect(port.state().peers).toHaveLength(2));
  mkdirSync(join(into, 'trip'));
  writeFileSync(join(into, 'trip/a.txt'), 'hello');
  port.send('at:10.1.1.7', [join(into, 'trip')]);
  await vi.waitFor(() => expect(port.state().transfers[0]?.step).toBe('done'));
  expect(air.made.send.mock.calls[0]?.[1].files.map(({ name }) => name)).toEqual([
    'trip',
    'trip/a.txt',
  ]);
  expect(port.state().transfers[0]).toMatchObject({
    direction: 'out',
    total: 5,
    moved: 5,
    way: 'air',
  });
  air.made.send.mockImplementation(async () => {
    throw new Error('ECONNREFUSED 10.1.1.7');
  });
  port.send('at:10.1.1.7', [join(into, 'trip')]);
  await vi.waitFor(() => expect(port.state().transfers[0]?.step).toBe('failed'));
  expect(port.state().transfers[0]?.problem).toBe('The device cannot be reached.');
  port.drop(port.state().transfers[0]?.id ?? '');
  expect(port.state().transfers).toHaveLength(1);
  await stop();
});

it('asks before it takes anything, and puts what came into the folder', async () => {
  const { port, stop, desks, into, save } = manager();
  port.change({ visible: 'everyone' });
  await vi.waitFor(() => expect(port.state().blocked).toBe(true));
  expect(JSON.parse(save.mock.lastCall?.[0])).toMatchObject({ visible: 'everyone' });
  const from = { name: 'Phone', kind: 'phone' as const };
  const files = [{ name: 'a.txt', size: 2 }];
  const never = new AbortController().signal;
  const first = desks.air?.offer({ from, files }, never);
  expect(readdirSync(into)).toEqual([]);
  port.answer(port.state().transfers[0]?.id ?? '', true);
  const taking = await first;
  await taking?.file(['a.txt'], bytes('hi'), 2);
  taking?.done();
  expect(port.state().transfers[0]).toMatchObject({ step: 'done', saved: [join(into, 'a.txt')] });
  const gone = new AbortController();
  const second = desks.air?.offer({ from, files }, gone.signal);
  gone.abort();
  expect(await second).toBeNull();
  expect(port.state().transfers[0]?.step).toBe('stopped');
  await stop();
});

it('hides again when the ten minutes are over', async () => {
  const kept = JSON.stringify({ visible: 'while', until: Date.now() - 1 });
  const { port, stop } = manager(kept);
  await vi.waitFor(() => expect(port.state().wishes.visible).toBe('off'));
  await stop();
});

it('replaces nothing, and keeps no half of a file', async () => {
  const into = folder();
  writeFileSync(join(into, 'a.txt'), 'mine');
  const saver = openSaver(into, vi.fn());
  await saver.file(['a.txt'], bytes('theirs'));
  await saver.file(['a.txt'], bytes('again'));
  await saver.file(['trip', 'day', 'b.txt'], bytes('b'), 1);
  await expect(saver.file(['c.txt'], bytes('more'), 2)).rejects.toThrow('More came');
  await expect(saver.file(['c.txt'], bytes('m'), 2)).rejects.toThrow('in the middle');
  expect(readdirSync(into).toSorted()).toEqual(['a 2.txt', 'a 3.txt', 'a.txt', 'trip']);
  expect(readFileSync(join(into, 'a.txt'), 'utf8')).toBe('mine');
  expect(saver.saved()).toEqual(['a 2.txt', 'a 3.txt', 'trip'].map((name) => join(into, name)));
});

it('knows whether the firewall lets others in', () => {
  const rule = '### tuple ### allow tcp 8771,8772,53317 0.0.0.0/0 any 0.0.0.0/0 in';
  expect(blocks('ENABLED=yes\n', '')).toBe(true);
  expect(blocks('ENABLED=yes\n', rule)).toBe(false);
  expect(blocks('ENABLED=no\n', '')).toBe(false);
  expect(blocks('', '')).toBe(false);
});

it('restores AirDrop after Avahi restarts without stopping LocalSend', async () => {
  const { port, air, local, resetDiscovery, stop } = manager();
  const leave = port.look();
  try {
    await vi.waitFor(() => expect(port.state().looking).toBe(true));
    resetDiscovery();
    await vi.waitFor(() => expect(air.made.look).toHaveBeenCalledTimes(2));
    expect(air.made.look).toHaveBeenLastCalledWith(true);
    expect(air.made.stop).toHaveBeenCalledOnce();
    expect(local.made.stop).not.toHaveBeenCalled();
  } finally {
    leave();
    await stop();
  }
});
