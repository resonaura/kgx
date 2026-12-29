/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { createMemoryStore } from '../../src/mocks/system.js';
import {
  openShortcuts,
  readOrder,
  readShortcuts,
  ShortcutsSession,
} from '../../src/programs/shortcuts/index.js';
import { moved, placed, without, newSteps } from '../../src/programs/shortcuts/library/steps.js';
import { fires, type Seen } from '../../src/programs/shortcuts/shell/serve.js';
import type { Automation, Trigger } from '../../src/programs/shortcuts/library/types.js';
import { computer, step } from './host.js';

const begin = (host = computer()) => {
  const store = createMemoryStore();
  return { ...host, keep: store, session: new ShortcutsSession(openShortcuts(store), host.host) };
};

it('edits steps, takes it back, and does it again', () => {
  const { session } = begin();
  session.create();
  session.insert('number');
  session.insert('notify');
  const [, notify] = session.steps;
  expect(session.steps.map(({ action }) => action)).toEqual(['number', 'notify']);

  session.edit((steps) => moved(steps, notify?.id ?? '', 0));
  expect(session.steps.map(({ action }) => action)).toEqual(['notify', 'number']);
  session.undo();
  session.undo();
  expect(session.steps.map(({ action }) => action)).toEqual(['number']);
  session.redo();
  expect(session.steps).toHaveLength(2);
});

it('moves and removes a block whole, and drops values that are not there any more', () => {
  const words = { menu: ['One', 'Two'] };
  const number = step('n', 'number', { number: ['1'] });
  const block = newSteps([number], 1, 'if', words);
  const all = placed([number], 1, block);
  expect(block[0]?.values.input).toEqual([{ of: 'step', id: 'n' }]);
  expect(all).toHaveLength(4);

  const first = moved(all, block[0]?.id ?? '', 0);
  expect(first.map(({ id }) => id)).toEqual([...block.map(({ id }) => id), 'n']);
  expect(first[0]?.values.input).toEqual([]);
  expect(without(all, block[0]?.id ?? '')).toEqual([number]);
});

it('keeps what it knows, and notes how each run ended', async () => {
  const { session, keep } = begin();
  const id = session.create();
  session.insert('lock');
  await session.run(id);
  await session.end();

  const again = readShortcuts(keep.load() ?? '');
  expect(again?.shortcuts[0]?.steps).toHaveLength(1);
  expect(again?.runs).toMatchObject([{ shortcut: id, status: 'completed', by: 'person' }]);
});

it('takes a shortcut from a file as a new one, without its keys and what is foreign', async () => {
  const { session, files } = begin();
  const id = session.create();
  session.insert('lock');
  session.bind(id, 'alt-super-r');
  await session.export(id);
  const [bytes] = files.values();
  if (!bytes) throw new Error('Nothing was written.');
  expect(new TextDecoder().decode(bytes)).not.toContain('alt-super-r');

  session.take(bytes);
  expect(session.library.shortcuts).toHaveLength(2);
  expect(new Set(session.library.shortcuts.map((one) => one.id)).size).toBe(2);
  session.take(new TextEncoder().encode('{"format":"other","shortcut":{}}'));
  expect(session.view.state().trouble).not.toBeNull();
  expect(session.library.shortcuts).toHaveLength(2);
});

it('gives the same keys to one shortcut only', () => {
  const { session } = begin();
  const [one, two] = [session.create(), session.create()];
  session.bind(one, 'alt-super-r');
  session.bind(two, 'alt-super-r');
  expect(session.shortcut(one)?.keys).toBeUndefined();
  expect(session.shortcut(two)?.keys).toBe('alt-super-r');
});

it('takes only whole orders from another process', () => {
  expect(readOrder({ do: 'volume', to: 30, more: 1 })).toEqual({ do: 'volume', to: 30 });
  expect(readOrder({ do: 'volume', to: '30' })).toBeNull();
  expect(readOrder({ do: 'dark', to: 'maybe' })).toBeNull();
  expect(readOrder({ do: 'open', app: 'notes', what: [1] })).toBeNull();
  expect(readOrder({ do: 'format-disk' })).toBeNull();
  expect(readOrder(null)).toBeNull();
});

const seen = (more: Partial<Seen> = {}): Seen => ({
  minute: '2026-12-29 08:29',
  day: 'tue',
  apps: new Set(),
  quiet: false,
  network: null,
  battery: 50,
  plugged: false,
  devices: new Set(),
  ...more,
});
const wish = (trigger: Trigger, on = true): Automation => ({
  id: 'a',
  on,
  trigger,
  shortcut: 's',
  ask: false,
});

it('fires once when what it waits for begins, and not while it lasts', () => {
  const half = seen({ minute: '2026-12-29 08:30' });
  const time: Trigger = { kind: 'time', at: '08:30', days: ['tue'] };
  expect(fires(wish(time), seen(), half)).toBe(true);
  expect(fires(wish(time), half, half)).toBe(false);
  expect(fires(wish(time, false), seen(), half)).toBe(false);
  expect(fires(wish({ ...time, days: ['mon'] }), seen(), half)).toBe(false);

  const low: Trigger = { kind: 'battery', when: 'below', level: 20 };
  expect(fires(wish(low), seen({ battery: 20 }), seen({ battery: 19 }))).toBe(true);
  expect(fires(wish(low), seen({ battery: 19 }), seen({ battery: 18 }))).toBe(false);

  const home: Trigger = { kind: 'wifi', when: 'leave', network: 'Home' };
  expect(fires(wish(home), seen({ network: 'Home' }), seen())).toBe(true);
  expect(fires(wish(home), seen({ network: 'Work' }), seen())).toBe(false);

  const opened: Trigger = { kind: 'app', when: 'open', app: 'notes' };
  expect(fires(wish(opened), seen(), seen({ apps: new Set(['notes']) }))).toBe(true);
});
