/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { connect } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DBusConnection, Variant } from '@kgx/platform-desktop';
import { fakeBus, type FakeBus } from '../../../../packages/platform/desktop/test/dbus/daemon.js';
import { AtspiPrograms, type Front } from '../../src/services/access/programs.js';
import { STATE } from '../../src/services/access/told.js';

const APP = ':1.40';
const at = (path: string) => [APP, `/a/${path}`];
const bits = (...states: number[]): number[] => {
  const both = [0, 0];
  for (const state of [STATE.showing, STATE.sensitive, ...states])
    both[state >> 5] = ((both[state >> 5] ?? 0) | (1 << (state & 31))) >>> 0;
  return both;
};
interface Thing {
  readonly role: string;
  readonly name: string;
  readonly states?: number[];
  readonly children?: readonly string[];
  readonly faces?: readonly string[];
  readonly text?: string;
}
const THINGS: Readonly<Record<string, Thing>> = {
  app: { role: 'application', name: 'Editor', children: ['other', 'win'] },
  other: { role: 'frame', name: 'Letter', children: ['stray'] },
  stray: { role: 'button', name: 'Wrong window' },
  win: {
    role: 'frame',
    name: 'Draft',
    states: bits(STATE.active),
    children: ['save', 'gone', 'secret', 'body', 'size'],
  },
  save: { role: 'push button', name: 'Save', faces: ['Component', 'Action'] },
  gone: { role: 'label', name: 'Hidden', states: [0, 0] },
  secret: { role: 'password text', name: 'Password', text: 'hunter2', faces: ['Text'] },
  body: {
    role: 'text',
    name: 'Body',
    text: 'Dear all',
    states: bits(STATE.focused, STATE.focusable, STATE.editable),
    faces: ['Component', 'Text'],
  },
  size: { role: 'slider', name: 'Size', faces: ['Component', 'Value'] },
};

let buses: FakeBus[] = [];
let clients: DBusConnection[] = [];
const report = vi.fn();
async function join(bus: FakeBus): Promise<DBusConnection> {
  const socket = connect({ path: bus.path });
  await new Promise((resolve) => socket.once('connect', resolve));
  const client = await DBusConnection.connect(socket, 1000);
  clients.push(client);
  return client;
}

beforeEach(async () => {
  buses = [await fakeBus(), await fakeBus()];
});
afterEach(async () => {
  for (const client of clients.splice(0)) client.close();
  await Promise.all(buses.map((bus) => bus.close()));
  vi.clearAllMocks();
});

async function setup(front: () => Front | null) {
  const [session, access] = buses;
  if (!session || !access) throw new Error('no bus');
  const set: unknown[][] = [];
  const asked: string[] = [];
  let level = 10;
  session.daemon = ({ member, body = [] }) => {
    if (member === 'GetAddress') return { signature: 's', body: ['unix:path=/a11y'] };
    if (member === 'GetAll')
      return { signature: 'a{sv}', body: [new Map([['IsEnabled', new Variant('b', false)]])] };
    if (member === 'Set') set.push([body[1], body[2]]);
    return { signature: '', body: [] };
  };
  access.daemon = ({ member = '', path = '', body = [], destination }) => {
    if (destination === 'org.a11y.atspi.Registry')
      return member === 'GetChildren'
        ? { signature: 'a(so)', body: [[at('app')]] }
        : { signature: '', body: [] };
    const id = path.slice(3);
    const thing = THINGS[id];
    if (!thing) return { signature: '', body: [] };
    asked.push(`${member} ${id}`);
    switch (member) {
      case 'GetChildren':
        return { signature: 'a(so)', body: [(thing.children ?? []).map(at)] };
      case 'GetRoleName':
        return { signature: 's', body: [thing.role] };
      case 'GetState':
        return { signature: 'au', body: [thing.states ?? bits()] };
      case 'GetInterfaces':
        return {
          signature: 'as',
          body: [(thing.faces ?? []).map((face) => `org.a11y.atspi.${face}`)],
        };
      case 'GetExtents':
        return { signature: '(iiii)', body: [[5, 6, 70, 20]] };
      case 'GetText':
        return { signature: 's', body: [thing.text ?? ''] };
      case 'Set': {
        const [, , value] = body;
        if (value instanceof Variant) level = Number(value.value);
        return { signature: '', body: [] };
      }
      case 'GetAll':
        return {
          signature: 'a{sv}',
          body: [
            new Map(
              body[0] === 'org.a11y.atspi.Value'
                ? [
                    ['MinimumValue', new Variant('d', 0)],
                    ['MaximumValue', new Variant('d', 100)],
                    ['MinimumIncrement', new Variant('d', 0)],
                    ['CurrentValue', new Variant('d', level)],
                  ]
                : [['Name', new Variant('s', thing.name)]],
            ),
          ],
        };
      default:
        return { signature: '', body: [] };
    }
  };
  const programs = new AtspiPrograms(await join(session), front, report, () => join(access));
  return { programs, set, asked, access };
}

describe('the windows of other programs', () => {
  it('are read, pressed and changed while somebody listens', async () => {
    let front: Front | null = { id: 4, title: 'Draft' };
    const { programs, set, asked } = await setup(() => front);
    const stop = programs.start();
    const tree = await vi.waitFor(() => {
      const now = programs.read();
      if (!now) throw new Error('nothing yet');
      return now;
    });
    expect(set).toHaveLength(2);
    expect(tree.children.map(({ role, label, value }) => [role, label, value])).toEqual([
      ['button', 'Save', undefined],
      ['textbox', 'Password', undefined],
      ['textbox', 'Body', 'Dear all'],
      ['slider', 'Size', '10'],
    ]);
    expect(tree.children[1]?.states.secret).toBe(true);
    expect(asked, 'a password is not even asked for').not.toContain('GetText secret');
    expect(tree.children[0]?.box).toEqual({ x: 5, y: 6, width: 70, height: 20 });
    expect(programs.focused()).toBe(tree.children[2]?.id);

    const [save, , body, size] = tree.children;
    if (!save || !body || !size) throw new Error('missing');
    expect(programs.press(save.id)).toBe(true);
    expect(programs.press(body.id), 'it has nothing to press').toBe(false);
    expect(programs.adjust(size.id, 1)).toBe(true);
    await vi.waitFor(() => expect(programs.read()?.children[3]?.value).toBe('15'));
    expect(asked).toContain('DoAction save');

    front = { id: 9, title: 'Nothing like it' };
    expect(programs.read(), 'never the window from before').toBeNull();
    front = null;
    expect(programs.read()).toBeNull();
    stop();
    await vi.waitFor(() => expect(set).toHaveLength(4));
    expect(report).not.toHaveBeenCalled();
  });

  it('are read anew when their program tells of a change', async () => {
    const { programs, asked, access } = await setup(() => ({ id: 4, title: 'Draft' }));
    const stop = programs.start();
    await vi.waitFor(() => expect(programs.read()).not.toBeNull());
    const before = asked.length;
    access.signal({
      path: '/a/body',
      interface: 'org.a11y.atspi.Event.Object',
      member: 'TextChanged',
      sender: APP,
      signature: '',
      body: [],
    });
    // Sooner than it would look by itself.
    await vi.waitFor(() => expect(asked.length).toBeGreaterThan(before), 1_500);
    stop();
  });
});
