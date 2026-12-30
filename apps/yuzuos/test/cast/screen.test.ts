/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it, vi } from 'vitest';
import type { PrivacyPort } from '@kgx/desktop';
import type { DBusConnection } from '@kgx/platform-desktop';
import type { Compositor, CompositorOutput } from '@kgx/spaces';
import { nodeNamed } from '../../src/services/cast/screen.js';
import { openPrivacyPortal } from '../../src/services/privacy/portal.js';
import { ScreenShares } from '../../src/services/privacy/shares.js';

const screens = (...names: string[]): Compositor => {
  const outputs = names.map((name, x) => ({ name, x, y: 0, dpms: true }) as CompositorOutput);
  const part: Partial<Compositor> = { state: () => ({ windows: [], outputs }) };
  return part as Compositor;
};
const asks = (handle: string, process?: number) => ({
  handle,
  process,
  appId: '',
  types: 1,
  started: true,
});

it('finds the number of a node by its name', () => {
  const dump = [{ id: 3 }, { id: 9, info: { props: { 'node.name': 'yuzu-screen-1' } } }];
  expect(nodeNamed(dump, 'yuzu-screen-1')).toBe(9);
  expect(nodeNamed(dump, 'other')).toBeUndefined();
  expect(nodeNamed(null, 'other')).toBeUndefined();
});

it('gives the screen of a cast to its own sender only, and the first one to others', async () => {
  const stop = vi.fn();
  const show = vi.fn(async () => ({ id: 7, width: 1920, height: 1080, stop }));
  const own = new Map([[42, 'CAST-1']]);
  const shares = new ScreenShares(screens('eDP-1', 'CAST-1'), vi.fn(), own, show);
  expect(await shares.open(asks('/a', 42))).toMatchObject({ id: 7 });
  await shares.open(asks('/b', 43));
  expect(show.mock.calls.map((call: unknown[]) => call[1])).toEqual(['CAST-1', 'eDP-1']);
  expect([shares.isOwn(42), shares.isOwn(43)]).toEqual([true, false]);
  shares.close('/a');
  expect(stop).toHaveBeenCalledTimes(1);
  // The program went away while its picture was being made.
  const late = shares.open(asks('/c'));
  shares.close('/c');
  expect(await late).toBeNull();
  shares.stop();
  expect(stop).toHaveBeenCalledTimes(3);
});

it('asks the person for others, by the process behind the request', async () => {
  const methods = new Map<string, (body: unknown[]) => unknown>();
  const bus: Partial<DBusConnection> = {
    export: (_path, one) => {
      for (const [name, { call }] of Object.entries(one.methods ?? {}))
        methods.set(`${one.name}.${name}`, call as (body: unknown[]) => unknown);
      return () => undefined;
    },
    call: async ({ member, body }) =>
      member === 'GetConnectionUnixProcessID' ? [body?.[0] === ':1.42' ? 42 : 43] : [],
    requestName: async () => true,
    hasOwner: async () => false,
  };
  const request = vi.fn(async () => 'denied');
  const privacy = { request, state: () => ({ entries: [] }), subscribe: () => () => undefined };
  await openPrivacyPortal({
    bus: bus as DBusConnection,
    privacy: privacy as object as PrivacyPort,
    isOwnShare: (process) => process === 42,
    onScreenCastStart: () => ({ id: 7, width: 1920, height: 1080 }),
  });
  const cast = (name: string, ...body: unknown[]) =>
    methods.get(`org.freedesktop.impl.portal.ScreenCast.${name}`)?.(body);
  const start = async (sender: string): Promise<unknown> => {
    const handle = `/org/freedesktop/portal/desktop/request/${sender}/t`;
    await cast('CreateSession', handle, `/session/${sender}`, '', new Map());
    const [answer] = (await cast('Start', handle, `/session/${sender}`, '', '', new Map())) as [
      number,
    ];
    return answer;
  };
  expect(await start('1_42')).toBe(0);
  expect(request).not.toHaveBeenCalled();
  expect(await start('1_43')).toBe(1);
  expect(request).toHaveBeenCalledTimes(1);
});
