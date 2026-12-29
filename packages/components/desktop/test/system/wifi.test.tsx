// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { WifiState } from '@kgx/shell';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act } from 'react';
import { DesktopShell } from '../../src/index.js';
import { createMockSystem } from '../../src/mocks/index.js';
import { settingsOf } from '../../src/core/settings.js';
import { ShellProvider } from '../../src/view/context.js';
import { createMockWifi } from '../../src/wireless/mock.js';
import { NetworkPage } from '../../src/wireless/network.js';
import { WifiPage } from '../../src/wireless/page.js';
import { NetworkGlyph, NetworkPanel } from '../../src/wireless/panel.js';
import { OFFER_MS, WifiWatch } from '../../src/wireless/watch.js';
import { offerOf, passwordFits, readWifiWishes, WIFI_WISHES } from '../../src/wireless/wifi.js';
import { screen } from '../fixtures/screen.js';

const FRAME = {
  id: 'one',
  frame: { x: 0, y: 0, width: 1000, height: 700 },
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
  scale: 1,
};
const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function Page({ shell }: { readonly shell: DesktopShell }) {
  const settings = React.useMemo(() => settingsOf(shell), [shell]);
  const state = React.useSyncExternalStore(settings.subscribe, settings.state, settings.state);
  return (
    <>
      <WifiPage state={state} change={settings.change} port={shell.ports.wifi} />
      <WifiWatch />
    </>
  );
}
const opened = () => {
  const system = createMockSystem({ content: () => null, startMs: 0 });
  const shell = new DesktopShell(system.ports, [FRAME], {});
  const page = screen(
    <ShellProvider value={shell}>
      <Page shell={shell} />
    </ShellProvider>,
  );
  return { shell, page, wifi: system.ports.wifi };
};

it('joins an open network at a press, and a protected one with its password', async () => {
  const { page, wifi } = opened();
  await later(3000);
  const inside = () => wifi.state().networks.find(({ connected }) => connected)?.name;
  page.click(page.named('Corner Cafe', 'button'));
  expect(inside()).toBe('Corner Cafe');
  page.click(page.named('Library', 'button'));
  expect(inside()).toBe('Corner Cafe');
  expect(wifi.state().asking?.network.name).toBe('Library');
  await later(500);
  expect(document.body.textContent).toContain('Password for “Library”');
  await act(async () => {
    const joined = wifi.more?.join({ name: 'Library', security: 'wpa2', password: 'long enough' });
    await vi.advanceTimersByTimeAsync(1000);
    await joined;
  });
  expect(inside()).toBe('Library');
  expect(wifi.state().asking).toBeUndefined();
  page.close();
});

it('hides networks with broken protection until the person wants to see them', async () => {
  const { page, shell } = opened();
  await later(3000);
  expect(page.root.textContent).not.toContain('Old Printer');
  act(() => shell.wish({ wifi: { ...WIFI_WISHES, legacy: true } }));
  expect(page.root.textContent).toContain('Old Printer');
  page.close();
});

it('forgets a network, and the next time it asks for the password again', async () => {
  const wifi = createMockWifi();
  await wifi.more?.forget('Home');
  expect(wifi.state().saved?.map(({ name }) => name)).not.toContain('Home');
  wifi.connect('home');
  expect(wifi.state().asking?.network.name).toBe('Home');
  await expect(wifi.more?.password('Home')).resolves.toBeUndefined();
});

it('tells of networks only while there is none that the computer joins by itself', async () => {
  const near = { id: 'a', name: 'Cafe', strength: 40 };
  const phone = { id: 'p', name: 'Phone', strength: 40, hotspot: true, known: true };
  const state = (networks: WifiState['networks']): WifiState => ({
    available: true,
    enabled: true,
    networks,
  });
  expect(offerOf(state([near]), WIFI_WISHES)?.kind).toBe('notify');
  expect(offerOf(state([near]), { ...WIFI_WISHES, networks: 'off' })).toBeNull();
  expect(offerOf(state([{ ...near, connected: true }]), WIFI_WISHES)).toBeNull();
  expect(offerOf(state([near, { ...near, id: 'b', name: 'Home', known: true }]), WIFI_WISHES)).toBe(
    null,
  );
  expect(offerOf(state([near, phone]), WIFI_WISHES)?.kind).toBe('ask');
  expect(offerOf(state([phone]), { ...WIFI_WISHES, hotspots: 'automatic' })?.kind).toBe('join');
  expect(offerOf({ ...state([near]), enabled: false }, WIFI_WISHES)).toBeNull();

  const { page, shell, wifi } = opened();
  shell.wish({ wifi: { ...WIFI_WISHES, hotspots: 'never' } });
  await act(async () => {
    await wifi.more?.forget('Home');
    await wifi.more?.forget('Workshop');
  });
  await later(OFFER_MS + 4000);
  const notes = shell.ports.notifications.state().filter(({ title }) => title.includes('Wi-Fi'));
  expect(notes).toHaveLength(1);
  act(() => shell.ports.notifications.open(notes[0]?.id ?? ''));
  expect(shell.state().bar).toEqual({ screen: 'one', id: 'wifi' });
  page.close();
});

it('reads wishes that are not whole, and knows which passwords can be', () => {
  expect(readWifiWishes({ networks: 'ask', hotspots: 7 }, WIFI_WISHES)).toEqual({
    ...WIFI_WISHES,
    networks: 'ask',
  });
  expect(passwordFits('wpa2', 'short')).toBe(false);
  expect(passwordFits('wpa3', 'short')).toBe(true);
  expect(passwordFits('none', '')).toBe(true);
});

it('shows the cable in the menu bar and in the panel, and keeps quiet about networks', async () => {
  const port = createMockWifi(true);
  const state = port.state();
  expect(state.cable).toBeDefined();
  expect(
    offerOf(
      { ...state, networks: state.networks.map((one) => ({ ...one, known: false })) },
      WIFI_WISHES,
    ),
  ).toBeNull();
  const system = createMockSystem({ content: () => null, startMs: 0, cable: true });
  const shell = new DesktopShell(system.ports, [FRAME], {});
  const page = screen(
    <ShellProvider value={shell}>
      <NetworkGlyph wifi={system.ports.wifi.state()} size={18} />
      <NetworkPanel onSettings={() => undefined} />
      <NetworkPage port={system.ports.wifi} />
    </ShellProvider>,
  );
  await later(100);
  expect(document.querySelectorAll('[data-kgx-kind="ethernet"]')).toHaveLength(2);
  expect(page.root.textContent).toContain('1000 Mbit/s');
  // The panel is still the one of Wi-Fi.
  page.named('Workshop', 'button');
  page.close();
});
