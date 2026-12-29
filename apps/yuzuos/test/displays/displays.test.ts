/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { connect } from 'node:net';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { moveDisplay, type StorePort } from '@kgx/desktop';
import { DBusConnection } from '@kgx/platform-desktop';
import { fakeBus } from '../../../../packages/platform/desktop/test/dbus/daemon.js';
import { Service } from '../../src/services/bus.js';
import { screensIn } from '../../src/services/displays/layout.js';
import { openHostDisplays, type HostDisplays } from '../../src/services/displays/manager.js';
import {
  borrowDisplays,
  DISPLAYS,
  offerDisplays,
  readChange,
  readDisplays,
} from '../../src/services/displays/shared.js';
import { openSway, readOutputs } from '../../src/services/displays/sway.js';
import { fakeSway, output } from './sway.js';

const report = vi.fn();
let sway: Awaited<ReturnType<typeof fakeSway>>;
let saved: string | null;
let opened: HostDisplays[];
const store: StorePort = { load: () => saved, save: (text) => void (saved = text) };
const open = async (): Promise<HostDisplays> => {
  const displays = await openHostDisplays({
    store,
    report,
    sway: (changed) => openSway(sway.path, changed, report),
  });
  opened.push(displays);
  return displays;
};
const seen = ({ port }: Pick<HostDisplays, 'port'>) =>
  port.state().displays.map(({ id, frame }) => [id, frame.x, frame.y, frame.width, frame.height]);

beforeEach(async () => {
  report.mockClear();
  saved = null;
  opened = [];
  sway = await fakeSway([
    output('HDMI-A-1', '7', 0, [1920, 1080]),
    output('eDP-1', '1', 1920, [1600, 1000]),
  ]);
});
afterEach(async () => {
  for (const { stop } of opened) stop();
  await sway.stop();
});

it('takes the panel of a laptop for the main one, and counts places from it', async () => {
  const displays = await open();
  expect(seen(displays)).toEqual([
    ['eDP-1', 0, 0, 1600, 1000],
    ['HDMI-A-1', -1920, 0, 1920, 1080],
  ]);
  expect(displays.port.state().displays[0]).toMatchObject({ name: 'Panel 1', turn: 0, scale: 1 });
  expect(sway.commands).toEqual([]);
  displays.port.setMain('HDMI-A-1');
  expect(seen(displays)[0]).toEqual(['HDMI-A-1', 0, 0, 1920, 1080]);
  // The person chose the display, whichever socket it is in.
  sway.outputs[0]!.name = 'DP-3';
  expect(seen(await open())[0]?.[0]).toBe('DP-3');
});

it('arranges, and does it again when the display comes back', async () => {
  const displays = await open();
  const { port } = displays;
  port.arrange(moveDisplay(port.state().displays, 'HDMI-A-1', { x: 0, y: -1080 }));
  await vi.waitFor(() => expect(seen(displays)[1]).toEqual(['HDMI-A-1', 0, -1080, 1920, 1080]));
  // Nothing lies before zero, where X11 has no places.
  expect(sway.outputs.map(({ rect }) => [rect.x, rect.y])).toEqual([
    [0, 0],
    [0, 1080],
  ]);
  const [other] = sway.outputs.splice(0, 1);
  sway.changed();
  await vi.waitFor(() => expect(seen(displays)).toHaveLength(1));
  sway.outputs.push({ ...other!, name: 'DP-3', rect: { ...other!.rect, x: 1600, y: 0 } });
  const before = sway.commands.length;
  sway.changed();
  await vi.waitFor(() => expect(seen(displays)[1]).toEqual(['DP-3', 0, -1080, 1920, 1080]));
  sway.changed();
  await vi.waitFor(() => expect(sway.commands).toHaveLength(before + 1));
});

it('changes the size, the way and the resolution, and closes the gap that this leaves', async () => {
  const displays = await open();
  const { port } = displays;
  port.change?.('HDMI-A-1', { scale: 1.5 });
  await vi.waitFor(() => expect(seen(displays)[1]).toEqual(['HDMI-A-1', -1280, 0, 1280, 720]));
  port.change?.('HDMI-A-1', { turn: 90 });
  await vi.waitFor(() => expect(seen(displays)[1]?.slice(3)).toEqual([720, 1280]));
  expect(sway.outputs[0]?.transform).toBe('90');
  expect(seen(displays)[1]?.[1]).toBe(-720);
  port.change?.('HDMI-A-1', { turn: 0, mode: { width: 1280, height: 720, refresh: 59_940 } });
  await vi.waitFor(() => expect(sway.outputs[0]?.current_mode.refresh).toBe(59_940));
  expect(report).not.toHaveBeenCalled();
});

it('keeps nothing that Sway has refused', async () => {
  const displays = await open();
  sway.refuse.mode = true;
  displays.port.change?.('eDP-1', { mode: { width: 1280, height: 720, refresh: 59_940 } });
  await vi.waitFor(() => expect(report).toHaveBeenCalledWith('Error: Sway: Bad mode'));
  expect(saved).toBeNull();
  await vi.waitFor(() => expect(seen(displays)[0]?.[3]).toBe(1600));
});

it('hands the displays to Settings over the bus', async () => {
  // One bus for each of the two programs. What Settings asks for goes on to the shell.
  const [shellBus, settingsBus] = await Promise.all([fakeBus(), fakeBus()]);
  const connected = async (path: string) => {
    const socket = connect({ path });
    await new Promise((resolve) => socket.once('connect', resolve));
    return DBusConnection.connect(socket, 1000);
  };
  shellBus.daemon = () => ({ signature: 'u', body: [1] });
  settingsBus.daemon = (message) => {
    if (message.member === 'GetNameOwner') return { signature: 's', body: [':1.1'] };
    if (message.destination !== DISPLAYS) return { signature: '', body: [] };
    const { path, interface: face, member, signature, body } = message;
    return shellBus
      .call({ path, interface: face, member, signature, body })
      .then((reply) => ({ signature: reply.signature ?? '', body: reply.body ?? [] }));
  };
  const [shell, settings] = await Promise.all([
    connected(shellBus.path),
    connected(settingsBus.path),
  ]);
  const told = () => shellBus.received.filter(({ member }) => member === 'Changed').length;
  const pass = async (before: number) => {
    await vi.waitFor(() => expect(told()).toBeGreaterThan(before));
    settingsBus.signal({
      path: '/org/yuzuos/Displays',
      interface: DISPLAYS,
      member: 'Changed',
      sender: ':1.1',
      signature: '',
      body: [],
    });
  };
  const displays = await open();
  const leave = await offerDisplays(shell, displays.port);
  const borrowed = await borrowDisplays(new Service(settings, DISPLAYS), report);
  await vi.waitFor(() => expect(borrowed.port.state()).toEqual(displays.port.state()));
  let before = told();
  borrowed.port.change?.('eDP-1', { turn: 180 });
  await pass(before);
  await vi.waitFor(() => expect(borrowed.port.state().displays[0]?.turn).toBe(180));
  expect(sway.outputs[1]?.transform).toBe('180');
  before = told();
  borrowed.port.setMain('HDMI-A-1');
  await pass(before);
  await vi.waitFor(() => expect(borrowed.port.state().displays[0]?.id).toBe('HDMI-A-1'));
  borrowed.stop();
  leave();
  shell.close();
  settings.close();
  await Promise.all([shellBus.close(), settingsBus.close()]);
});

it('takes only what is in order', () => {
  const good = output('DP-1', '4', 0, [800, 600]);
  const bad = [{ ...good, name: 'DP-1; exit' }, { ...good, active: false }, { name: 'DP-2' }, 7];
  expect(readOutputs([good, ...bad]).map(({ name }) => name)).toEqual(['DP-1']);
  expect(readOutputs({})).toEqual([]);
  expect(readDisplays('[{"id":"a"},7]')).toEqual([]);
  expect(readDisplays('{')).toEqual([]);
  expect(readChange('{"scale":99,"turn":45,"mode":{"width":0}}')).toEqual({});
});

it('lays the screens in the window only when it is over all of them', async () => {
  const { displays } = (await open()).port.state();
  expect(screensIn(displays, 3520, 1080)?.map(({ id, frame }) => [id, frame.x])).toEqual([
    ['eDP-1', 1920],
    ['HDMI-A-1', 0],
  ]);
  expect(screensIn(displays, 1600, 1000)).toBeUndefined();
  expect(screensIn([], 1600, 1000)).toBeUndefined();
});
