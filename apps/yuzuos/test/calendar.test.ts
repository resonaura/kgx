/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AppHost } from '@kgx/app';
import { createValue } from '@kgx/desktop';
import { firstCalendar, type Ring } from '@kgx/desktop/data';
import { acceleratorOf, shareMenus } from '../src/host/menus.js';
import { keysOf } from '../src/apps/menus.js';
import { openAlarms } from '../src/services/alarms.js';

const MINUTE = 60_000;
let folder: string;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  folder = await mkdtemp(join(tmpdir(), 'yuzuos-alarms-'));
});
afterEach(async () => {
  vi.useRealTimers();
  await rm(folder, { recursive: true, force: true });
});

it('rings once for an event, whatever happens to the calendar meanwhile', async () => {
  // Tea is at ten, and rings a quarter before.
  const day = new Date(2026, 11, 24, 9, 0).getTime();
  let now = day;
  const file = join(folder, 'calendar.db');
  const rings: Ring[] = [];
  const report = vi.fn();
  const close = vi.fn(async () => undefined);
  const load = vi.fn(async () => firstCalendar(day));
  const stop = openAlarms({
    file,
    report,
    ring: (ring) => rings.push(ring),
    now: () => now,
    everyMs: 1000,
    connect: async () => ({ load, close }),
  });
  const pass = async (minutes: number): Promise<void> => {
    now += minutes * MINUTE;
    vi.advanceTimersByTime(1000);
    await new Promise((resolve) => setTimeout(resolve, 30));
  };
  await pass(1);
  expect(load).not.toHaveBeenCalled();
  await writeFile(file, 'a');
  await pass(1);
  await pass(1);
  // It is read again only when it is another.
  expect(load).toHaveBeenCalledTimes(1);
  expect(rings).toEqual([]);
  load.mockRejectedValueOnce(new Error('busy'));
  await writeFile(`${file}-wal`, 'b');
  await pass(45);
  expect(report).toHaveBeenCalledOnce();
  expect(rings).toEqual([]);
  await pass(1);
  expect(rings.map(({ title }) => title)).toEqual(['Tea with Mira']);
  expect(rings[0]?.body).toContain('Tea House');
  await pass(1);
  expect(rings).toHaveLength(1);
  expect(close).toHaveBeenCalledTimes(3);
  stop();
});

it('tells the menus of a program again when they are others', async () => {
  const state = createValue({ on: false });
  const chosen = vi.fn();
  let select: (id: string) => void = () => undefined;
  const set = vi.fn<AppHost['applicationMenu']['set']>(async () => undefined);
  const stop = shareMenus(
    {
      support: { supported: true },
      set,
      onSelect: (listener) => {
        select = listener;
        return () => (select = () => undefined);
      },
    },
    () => [
      {
        id: 'file',
        label: 'File',
        items: [
          { label: 'New', shortcut: '⇧⌘N', disabled: state.state().on, onSelect: chosen },
          'separator',
          { label: 'More', submenu: [{ label: 'Deep', onSelect: () => chosen('deep') }] },
        ],
      },
    ],
    [state.subscribe],
    vi.fn(),
  );
  expect(set).toHaveBeenCalledTimes(1);
  expect(set.mock.lastCall?.[0]).toMatchObject([
    { items: [{ id: 'file.0', accelerator: 'Shift+CmdOrCtrl+N', enabled: true }, {}, {}] },
  ]);
  select('file.2.0');
  expect(chosen).toHaveBeenCalledWith('deep');
  state.set((before) => ({ ...before }));
  await Promise.resolve();
  expect(set).toHaveBeenCalledTimes(1);
  state.set(() => ({ on: true }));
  await Promise.resolve();
  expect(set).toHaveBeenCalledTimes(2);
  stop();
  expect(keysOf(acceleratorOf('⇧⌘N'))).toBe('⇧⌘N');
});
