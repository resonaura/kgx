// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BatteryIcon,
  BatteryPanel,
  BluetoothPanel,
  clockLabel,
  ControlPanel,
  FocusPanel,
  InputBadge,
  InputPanel,
  mergeNetworks,
  MenuBar,
  signalIcon,
  SoundPanel,
  volumeIcon,
  WifiPanel,
  type SoundState,
  type WifiState,
} from '../src/index.js';
import { screen, type Screen } from './fixtures/screen.js';

let shown: Screen | undefined;
afterEach(() => shown?.close());

const WIFI: WifiState = {
  available: true,
  enabled: true,
  networks: [
    { id: '1', name: 'Home', strength: 40, known: true, secure: true },
    { id: '2', name: 'Home', strength: 80, known: true, secure: true, connected: true },
    { id: '3', name: 'Cafe', strength: 90 },
    { id: '4', name: 'Phone', strength: 60, hotspot: true },
  ],
};
const SOUND: SoundState = {
  available: true,
  volume: 60,
  muted: false,
  outputs: ['Speakers', 'Headphones', 'Display'].map((name, index) => ({
    id: name,
    name,
    selected: index === 0,
  })),
};

function Bar({ log }: { readonly log: (what: string) => void }) {
  const [open, setOpen] = React.useState<string | null>(null);
  return (
    <MenuBar
      open={open}
      onOpenChange={setOpen}
      menus={[
        {
          id: 'system',
          label: 'System',
          symbol: 'Y',
          items: [{ label: 'Sleep', onSelect: () => log('sleep') }],
        },
        { id: 'app', label: 'Files', strong: true, items: [{ label: 'Quit' }] },
      ]}
      status={[
        { id: 'search', label: 'Search', onActivate: () => log('search') },
        { id: 'wifi', label: 'Wi-Fi', panel: 'networks' },
      ]}
    />
  );
}

describe('MenuBar', () => {
  const item = (id: string): HTMLElement => {
    const found = shown?.all(`[data-bar-id="${id}"]`)[0];
    if (!found) throw new Error(id);
    return found;
  };

  it('opens a menu, goes to the next one under the pointer, and chooses', () => {
    const log = vi.fn();
    shown = screen(<Bar log={log} />);
    shown.enter(item('app'));
    expect(item('app').getAttribute('aria-expanded')).toBe('false');
    shown.click(item('app'));
    expect(item('app').getAttribute('aria-expanded')).toBe('true');
    shown.enter(item('system'));
    expect(item('app').getAttribute('aria-expanded')).toBe('false');
    shown.click(shown.named(/Sleep/, 'menuitem'));
    expect(log).toHaveBeenCalledWith('sleep');
    expect(item('system').getAttribute('aria-expanded')).toBe('false');
  });

  it('walks with the arrows and takes an open menu along', () => {
    const log = vi.fn();
    shown = screen(<Bar log={log} />);
    expect(shown.all('[data-bar-id][tabindex="0"]')).toEqual([item('system')]);
    item('system').focus();
    shown.key(item('system'), 'ArrowDown');
    expect(item('system').getAttribute('aria-expanded')).toBe('true');
    shown.key(item('system'), 'ArrowRight');
    expect(item('app').getAttribute('aria-expanded')).toBe('true');
    shown.key(item('app'), 'ArrowRight');
    expect(item('app').getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(item('search'));
    shown.click(item('search'));
    expect(log).toHaveBeenCalledWith('search');
    shown.click(item('wifi'));
    expect(document.body.textContent).toContain('networks');
  });

  it('writes the time in the language of the person', () => {
    const now = new Date(Date.UTC(2026, 11, 24, 15, 4));
    expect(clockLabel(now, 'en-US', { timeZone: 'UTC' })).toMatch(/^Thu Dec 24 {2}3:04.PM$/);
    expect(clockLabel(now, 'uk', { timeZone: 'UTC' })).toMatch(/^чт 24 груд\. {2}15:04$/);
  });

  it('animates status panels from the bar edge with closing retention and motion blur', () => {
    const frames: FrameRequestCallback[] = [];
    const origRaf = globalThis.requestAnimationFrame;
    const origCancel = globalThis.cancelAnimationFrame;
    let nextId = 1;
    globalThis.requestAnimationFrame = (cb) => {
      frames.push(cb);
      return nextId++;
    };
    globalThis.cancelAnimationFrame = () => undefined;
    try {
      const StatefulBar = () => {
        const [open, setOpen] = React.useState<string | null>(null);
        return (
          <MenuBar
            open={open}
            onOpenChange={setOpen}
            menus={[]}
            status={[
              {
                id: 'battery',
                label: 'Battery',
                panel:
                  open === 'battery' ? (
                    <BatteryPanel
                      state={{ available: true, level: 72, charging: false, plugged: false }}
                    />
                  ) : null,
              },
            ]}
          />
        );
      };
      shown = screen(<StatefulBar />);
      shown.click(item('battery'));
      const openPopover = document.querySelector<HTMLElement>('[data-kgx-kind="popover"]');
      expect(openPopover).not.toBeNull();
      expect(openPopover?.style.transformOrigin).toBe('100% 0%');
      expect(document.body.textContent).toContain('72%');

      shown.click(item('battery'));
      const closingPopover = document.querySelector<HTMLElement>('[data-kgx-kind="popover"]');
      expect(closingPopover).not.toBeNull();
      expect(closingPopover?.getAttribute('data-closing')).toBe('true');
      expect(document.body.textContent).toContain('72%');

      act(() => {
        const queued = frames.splice(0);
        const now = performance.now() + 16;
        for (const cb of queued) cb(now);
      });
      const blurredPopover = document.querySelector<HTMLElement>('[data-kgx-kind="popover"]');
      expect(blurredPopover?.style.filter).toMatch(/^blur\(.+px\)$/);
    } finally {
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCancel;
    }
  });
});

describe('the panels', () => {
  it('keeps one entry for a network with several access points', () => {
    expect(mergeNetworks(WIFI.networks).map(({ id }) => id)).toEqual(['2', '3', '4']);
    expect([20, 50, 90].map(signalIcon)).toEqual(['wifi-low', 'wifi-medium', 'wifi']);
    expect([0, 20, 90].map(volumeIcon)).toEqual(['volume-x', 'volume-1', 'volume-2']);
  });

  it('shows known networks and the others on request', () => {
    const select = vi.fn();
    const toggle = vi.fn();
    shown = screen(<WifiPanel state={WIFI} onToggle={toggle} onSelect={select} />);
    expect(shown.named('Home').getAttribute('aria-pressed')).toBe('true');
    expect(shown.root.textContent).not.toContain('Cafe');
    shown.click(shown.named('Other Networks'));
    shown.click(shown.named('Cafe'));
    expect(select).toHaveBeenCalledWith(expect.objectContaining({ id: '3' }));
    shown.click(shown.named('Wi-Fi', 'switch'));
    expect(toggle).toHaveBeenCalledWith(false);
    shown.render(
      <WifiPanel state={{ ...WIFI, enabled: false }} onToggle={toggle} onSelect={select} />,
    );
    expect(shown.root.textContent).toContain('Wi-Fi is off');
  });

  it('chooses an output and shows the rest of a long list', () => {
    const output = vi.fn();
    shown = screen(<SoundPanel state={SOUND} visible={2} onVolume={vi.fn()} onOutput={output} />);
    expect(shown.root.textContent).not.toContain('Display');
    shown.click(shown.named('Show More'));
    shown.click(shown.named('Display'));
    expect(output).toHaveBeenCalledWith(expect.objectContaining({ id: 'Display' }));
    expect(shown.named('Volume')).toBeTruthy();
  });

  it('tells the state of the battery, the language and the focus', () => {
    const low = vi.fn();
    const focus = vi.fn();
    const source = vi.fn();
    shown = screen(
      <>
        <BatteryPanel
          state={{ available: true, level: 41.6, charging: false, plugged: false, lowPower: false }}
          onLowPower={low}
        />
        <FocusPanel enabled={false} onToggle={focus} />
        <InputPanel
          sources={[
            { id: 'us', name: 'ABC', short: 'US', selected: true },
            { id: 'ua', name: 'Ukrainian', short: 'UA' },
          ]}
          onSelect={source}
        />
      </>,
    );
    expect(shown.root.textContent).toContain('42%');
    shown.click(shown.named('Low Power'));
    shown.click(shown.named('Do Not Disturb'));
    shown.click(shown.named('Ukrainian'));
    expect(low).toHaveBeenCalledWith(true);
    expect(focus).toHaveBeenCalledWith(true);
    expect(source).toHaveBeenCalledWith(expect.objectContaining({ id: 'ua' }));
  });

  it('gathers them in Control Center', () => {
    const wifi = vi.fn();
    const props = {
      wifi: WIFI,
      bluetooth: { available: false, enabled: false, devices: [] },
      sound: SOUND,
      focus: true,
      onWifi: wifi,
      onBluetooth: vi.fn(),
      onFocus: vi.fn(),
      onVolume: vi.fn(),
      onBrightness: vi.fn(),
    };
    shown = screen(<ControlPanel {...props} display={{ brightness: 50 }} />);
    shown.click(shown.named('Wi-Fi, Home'));
    expect(wifi).toHaveBeenCalledOnce();
    expect(shown.named('Bluetooth, Unavailable').getAttribute('aria-pressed')).toBe('false');
    expect(shown.named('Brightness')).toBeTruthy();
    shown.render(<ControlPanel {...props} display={{}} />);
    expect(shown.root.textContent).not.toContain('Display');
  });

  it('paints the battery fill yellow in Low Power mode', () => {
    const fills = (): string[] =>
      [
        ...document.querySelectorAll<HTMLElement>(
          '[data-kgx-kind="battery"] [data-kgx-kind="vector-markup"]',
        ),
      ].map((el) => el.style.color);
    shown = screen(<BatteryIcon level={72} lowPower />);
    const lowPowerFill = fills()[1];
    expect(lowPowerFill).toBeTruthy();

    shown.render(<BatteryIcon level={72} />);
    const normalFill = fills()[1];
    expect(normalFill).not.toBe(lowPowerFill);

    shown.render(<BatteryIcon level={15} />);
    const criticalFill = fills()[1];
    expect(criticalFill).not.toBe(lowPowerFill);
    expect(criticalFill).not.toBe(normalFill);
  });

  it('forwards Option-click on status items and triggers onOptionActivate when provided', () => {
    const onOpenChange = vi.fn();
    const onOptionActivate = vi.fn();
    shown = screen(
      <MenuBar
        open={null}
        onOpenChange={onOpenChange}
        menus={[]}
        status={[
          { id: 'wifi', label: 'Wi-Fi', panel: 'networks' },
          { id: 'clock', label: 'Clock', panel: 'notices', onOptionActivate },
        ]}
      />,
    );
    const wifiBtn = shown.all('[data-bar-id="wifi"]')[0];
    const clockBtn = shown.all('[data-bar-id="clock"]')[0];
    if (!wifiBtn || !clockBtn) throw new Error('missing buttons');
    act(() => {
      wifiBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, altKey: true }));
    });
    expect(onOpenChange).toHaveBeenLastCalledWith('wifi', { alt: true });

    act(() => {
      wifiBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, altKey: false }));
    });
    expect(onOpenChange).toHaveBeenLastCalledWith('wifi', undefined);

    act(() => {
      clockBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, altKey: true }));
    });
    expect(onOptionActivate).toHaveBeenCalledOnce();
  });

  it('renders diagnostic Wi-Fi, Bluetooth, Sound, and Battery details when diagnostic is true', () => {
    const onInput = vi.fn();
    const onToggleLogging = vi.fn();
    const onCopyDiagnostics = vi.fn();
    shown = screen(
      <>
        <WifiPanel
          diagnostic
          state={{
            ...WIFI,
            address: 'a0:78:17:9f:7a:e9',
            diagnostics: {
              interfaceName: 'en0',
              ip: '192.168.1.25',
              router: '192.168.1.1',
              bssid: 'b4:b9:e6:92:6c:05',
              channel: 'DFS, 60 (5 GHz, 80 MHz)',
              countryCode: 'CA',
              rssi: -47,
              noise: -92,
              txRate: 700,
              phyMode: '802.11ax',
              mcsIndex: 6,
              nss: 2,
            },
          }}
          onToggle={vi.fn()}
          onSelect={vi.fn()}
          onToggleLogging={onToggleLogging}
          onCopyDiagnostics={onCopyDiagnostics}
        />
        <BluetoothPanel
          diagnostic
          state={{
            available: true,
            enabled: true,
            adapterName: 'MacBook Andrii',
            address: 'A0:78:17:9F:C1:62',
            version: '24.1.548.4083',
            discoverable: false,
            devices: [
              {
                id: 'pods',
                name: 'AirPods Pro',
                kind: 'earbuds',
                address: '2C:76:00:74:36:1C',
                version: '6F21',
              },
            ],
          }}
          onToggle={vi.fn()}
          onSelect={vi.fn()}
        />
        <SoundPanel
          diagnostic
          visible={1}
          state={{
            ...SOUND,
            inputs: [
              { id: 'mic-1', name: 'Built-in Microphone', kind: 'builtin', selected: true },
              { id: 'mic-2', name: 'Studio USB Mic', kind: 'usb' },
            ],
          }}
          onVolume={vi.fn()}
          onOutput={vi.fn()}
          onInput={onInput}
        />
        <BatteryPanel
          diagnostic
          state={{
            available: true,
            level: 85,
            charging: false,
            plugged: false,
            condition: 'Normal',
            health: 96,
            cycles: 42,
            watts: 8.5,
          }}
        />
      </>,
    );
    const text = shown.root.textContent ?? '';
    expect(text).toContain('Interface Name: en0');
    expect(text).toContain('Hardware Address: a0:78:17:9f:7a:e9');
    expect(text).toContain('IP Address: 192.168.1.25');
    expect(text).toContain('BSSID: b4:b9:e6:92:6c:05');
    expect(text).toContain('Tx Rate: 700 Mb/s');
    expect(text).toContain('PHY Mode: 802.11ax');
    expect(text).toContain('Discoverable: Off');
    expect(text).toContain('Name: MacBook Andrii');
    expect(text).toContain('Address: 2C:76:00:74:36:1C');
    expect(text).toContain('Firmware Version: 6F21');
    // Sound diagnostic shows all outputs without truncation AND lists Input devices.
    expect(text).toContain('Display');
    expect(text).not.toContain('Show More');
    expect(text).toContain('Built-in Microphone');
    expect(text).toContain('Studio USB Mic');
    expect(text).toContain('Condition: Normal');
    expect(text).toContain('Maximum Capacity: 96%');
    expect(text).toContain('Cycle Count: 42');
    expect(text).toContain('Power Draw: 8.5 W');

    shown.click(shown.named('Enable Wi-Fi Logging'));
    shown.click(shown.named('Create Diagnostics Report…'));
    shown.click(shown.named('Studio USB Mic'));
    expect(onToggleLogging).toHaveBeenCalledOnce();
    expect(onCopyDiagnostics).toHaveBeenCalledOnce();
    expect(onInput).toHaveBeenCalledWith(expect.objectContaining({ id: 'mic-2' }));
  });

  it('supports outline and solid InputBadge styles and renders all InputPanel badges solid', () => {
    shown = screen(
      <>
        <InputBadge>DE</InputBadge>
        <InputBadge solid>UA</InputBadge>
        <InputPanel
          sources={[
            { id: 'us', name: 'ABC', short: 'A', selected: true },
            { id: 'de', name: 'German', short: 'DE' },
            { id: 'ua', name: 'Ukrainian', short: 'UA' },
          ]}
          onSelect={vi.fn()}
        />
      </>,
    );
    const badges = shown.all('[data-kgx-kind="input-badge"]');
    expect(badges.map((el) => el.getAttribute('data-badge-style'))).toEqual([
      'outline',
      'solid',
      'solid',
      'solid',
      'solid',
    ]);
  });
});
