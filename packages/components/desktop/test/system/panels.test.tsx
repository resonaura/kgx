// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { KgxIcon } from '@kgx/ui';
import { DesktopShell } from '../../src/core/shell.js';
import { createMockSystem } from '../../src/mocks/index.js';
import { initialDemoWishes } from '../../src/mocks/first.js';
import { linkTo } from '../../src/programs/links.js';
import { detectUserInputSources, isSolidInputBadge, MENU } from '../../src/settings/preferences.js';
import { ShellProvider } from '../../src/view/context.js';
import { useStatus } from '../../src/view/status.js';
import { screen } from '../fixtures/screen.js';

const FRAME = { id: 'one', frame: { x: 0, y: 0, width: 1000, height: 700 }, scale: 1 };
const PAGES = {
  wifi: 'Wi-Fi',
  bluetooth: 'Bluetooth',
  sound: 'Sound',
  battery: 'Battery',
  input: 'Keyboard',
  focus: 'Notifications',
};
const show = vi.fn();

function Open({ id, locked }: { readonly id: string; readonly locked: boolean }) {
  return useStatus(id, show, locked ? 'lockscreen' : 'menubar').find((item) => item.id === id)
    ?.panel;
}

it('leads from every panel to its page of the settings, and from a locked screen nowhere', () => {
  const system = createMockSystem({ content: () => null, startMs: 0 });
  const shell = new DesktopShell(
    system.ports,
    [{ ...FRAME, insets: { top: 0, right: 0, bottom: 0, left: 0 } }],
    {},
  );
  const open = vi.spyOn(shell, 'openWith').mockImplementation(() => undefined);
  for (const [id, name] of Object.entries(PAGES)) {
    for (const locked of [false, true]) {
      const page = screen(
        <ShellProvider value={shell}>
          <Open id={id} locked={locked} />
        </ShellProvider>,
      );
      const last = page.all('[data-kgx-kind="shell-panel-row"]').at(-1);
      const leads = last?.textContent?.endsWith('Settings…') ?? false;
      expect([id, locked, leads]).toEqual([id, locked, !locked]);
      if (last && !locked) {
        page.click(last);
        expect(open.mock.lastCall?.[1]).toEqual([linkTo('page', name)]);
      }
      page.close();
    }
  }
});

function BluetoothSymbol({ open = null }: { readonly open?: string | null }) {
  return useStatus(open, show, 'menubar').find((item) => item.id === 'bluetooth')?.symbol ?? null;
}

it('renders the Bluetooth glyph (not link) in the menu bar and dims it when off', () => {
  const system = createMockSystem({ content: () => null, startMs: 0 });
  const shell = new DesktopShell(
    system.ports,
    [{ ...FRAME, insets: { top: 0, right: 0, bottom: 0, left: 0 } }],
    {},
  );
  const { menu } = shell.state().wishes;
  shell.wish({ menu: { ...menu, modules: { ...menu.modules, bluetooth: 'always' } } });

  const expected = screen(<KgxIcon name="bluetooth" size={16} />);
  const expectedSvg = expected.root.querySelector('svg')?.innerHTML ?? '';
  expected.close();
  const wrong = screen(<KgxIcon name="link" size={16} />);
  const wrongSvg = wrong.root.querySelector('svg')?.innerHTML ?? '';
  wrong.close();
  expect(expectedSvg.length).toBeGreaterThan(0);
  expect(expectedSvg).not.toBe(wrongSvg);

  system.ports.bluetooth.enable(true);
  const on = screen(
    <ShellProvider value={shell}>
      <BluetoothSymbol />
    </ShellProvider>,
  );
  expect(on.root.querySelector('svg')?.innerHTML).toBe(expectedSvg);
  expect(on.all('[style*="opacity: 0.45"]')).toHaveLength(0);
  on.close();

  system.ports.bluetooth.enable(false);
  const off = screen(
    <ShellProvider value={shell}>
      <BluetoothSymbol />
    </ShellProvider>,
  );
  expect(off.root.querySelector('svg')?.innerHTML).toBe(expectedSvg);
  expect(off.all('[style*="opacity: 0.45"]')).toHaveLength(1);
  off.close();
});

function DiagnosticOpen({ id }: { readonly id: string }) {
  return useStatus(id, show, 'menubar', false, true).find((item) => item.id === id)?.panel;
}

function ClockStatus({ onReady }: { readonly onReady: (fn: (() => void) | undefined) => void }) {
  const item = useStatus(null, show, 'menubar').find((entry) => entry.id === 'clock');
  onReady(item?.onOptionActivate);
  return null;
}

function InputBarSymbol() {
  return useStatus(null, show, 'menubar').find((entry) => entry.id === 'input')?.symbol ?? null;
}

it('shows Option-click diagnostic details for Wi-Fi, Bluetooth, Sound, Battery and toggles DND on clock', () => {
  const system = createMockSystem({ content: () => null, startMs: 0 });
  const shell = new DesktopShell(
    system.ports,
    [{ ...FRAME, insets: { top: 0, right: 0, bottom: 0, left: 0 } }],
    {},
  );
  const { menu } = shell.state().wishes;
  shell.wish({ menu: { ...menu, modules: { ...menu.modules, bluetooth: 'always' } } });

  const wifi = screen(
    <ShellProvider value={shell}>
      <DiagnosticOpen id="wifi" />
    </ShellProvider>,
  );
  expect(wifi.root.textContent).toContain('Interface Name: en0');
  expect(wifi.root.textContent).toContain('IP Address: 192.0.2.24');
  expect(wifi.root.textContent).toContain('PHY Mode: 802.11ax');
  wifi.close();

  const bt = screen(
    <ShellProvider value={shell}>
      <DiagnosticOpen id="bluetooth" />
    </ShellProvider>,
  );
  expect(bt.root.textContent).toContain('Discoverable: Off');
  expect(bt.root.textContent).toContain('Address: 2C:76:00:74:36:1C');
  expect(bt.root.textContent).toContain('Firmware Version: 6F21');
  bt.close();

  const sound = screen(
    <ShellProvider value={shell}>
      <DiagnosticOpen id="sound" />
    </ShellProvider>,
  );
  expect(sound.root.textContent).toContain('Input');
  expect(sound.root.textContent).toContain('Built-in Microphone');
  expect(sound.root.textContent).toContain('Studio USB Microphone');
  sound.click(sound.named('Studio USB Microphone'));
  expect(system.ports.sound.state().inputs?.find((i) => i.selected)?.id).toBe('usb-mic');
  sound.close();

  const battery = screen(
    <ShellProvider value={shell}>
      <DiagnosticOpen id="battery" />
    </ShellProvider>,
  );
  expect(battery.root.textContent).toContain('Condition: Normal');
  expect(battery.root.textContent).toContain('Maximum Capacity: 96%');
  expect(battery.root.textContent).toContain('Cycle Count: 42');
  battery.close();

  let toggleDnd: (() => void) | undefined;
  const clock = screen(
    <ShellProvider value={shell}>
      <ClockStatus onReady={(fn) => void (toggleDnd = fn)} />
    </ShellProvider>,
  );
  expect(shell.state().wishes.quiet).toBe(false);
  act(() => toggleDnd?.());
  expect(shell.state().wishes.quiet).toBe(true);
  clock.close();
});

it('defaults input sources to English only, detects user browser languages in demo, and styles bar badges per script', () => {
  expect(MENU.sources).toEqual(['us']);
  expect(detectUserInputSources([])).toEqual(['us']);
  expect(detectUserInputSources(['en-US'])).toEqual(['us']);
  expect(detectUserInputSources(['uk-UA', 'en-US'])).toEqual(['us', 'ua']);
  expect(detectUserInputSources(['ru-RU', 'de-DE', 'fr-FR'])).toEqual(['us', 'ru', 'de']);
  expect(initialDemoWishes(undefined, ['ja-JP']).menu?.sources).toEqual(['us', 'jp']);

  expect(isSolidInputBadge({ id: 'us', short: 'A' })).toBe(false);
  expect(isSolidInputBadge({ id: 'de', short: 'DE' })).toBe(false);
  expect(isSolidInputBadge({ id: 'ua', short: 'UA' })).toBe(true);
  expect(isSolidInputBadge({ id: 'ru', short: 'RU' })).toBe(true);
  expect(isSolidInputBadge({ id: 'jp', short: 'JP' })).toBe(true);

  const system = createMockSystem({ content: () => null, startMs: 0 });
  const shell = new DesktopShell(
    system.ports,
    [{ ...FRAME, insets: { top: 0, right: 0, bottom: 0, left: 0 } }],
    { menu: { ...MENU, sources: ['us', 'ua'] } },
  );
  const latin = screen(
    <ShellProvider value={shell}>
      <InputBarSymbol />
    </ShellProvider>,
  );
  expect(latin.all('[data-kgx-kind="input-badge"]')[0]?.getAttribute('data-badge-style')).toBe(
    'outline',
  );
  latin.close();

  system.ports.input.select('ua');
  const cyrillic = screen(
    <ShellProvider value={shell}>
      <InputBarSymbol />
    </ShellProvider>,
  );
  expect(cyrillic.all('[data-kgx-kind="input-badge"]')[0]?.getAttribute('data-badge-style')).toBe(
    'solid',
  );
  cyrillic.close();
});
