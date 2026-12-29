// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BluetoothPage } from '../../src/bluetooth/page.js';
import { DeviceSettings } from '../../src/bluetooth/dialogs.js';
import { createMockBluetooth } from '../../src/bluetooth/mock.js';
import { codeFits, nameFits } from '../../src/bluetooth/port.js';
import { screen } from '../fixtures/screen.js';

const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const text = () => document.body.textContent;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('finds devices while the page is open, and pairs one after its code is compared', async () => {
  const port = createMockBluetooth();
  const page = screen(<BluetoothPage port={port} alone />);
  expect(port.state().searching).toBe(true);
  expect(text()).toContain('L 80%  R 75%');
  await later(1500);
  expect(port.state().nearby?.map(({ name }) => name)).toContain('Phone');
  let paired: Promise<void> | undefined;
  act(() => void (paired = port.more?.pair('phone')));
  await later(300);
  expect(text()).toContain('248 160');
  act(() => port.more?.answer(true));
  await later(800);
  await paired;
  expect(port.state().asking).toBeUndefined();
  expect(port.state().devices.find(({ id }) => id === 'phone')?.connected).toBe(true);
  expect(port.state().nearby?.some(({ id }) => id === 'phone')).toBe(false);
  page.close();
  expect(port.state().searching).toBeUndefined();
  expect(port.state().visible).toBeUndefined();
});

it('leaves a device that the person refused where it was', async () => {
  const port = createMockBluetooth();
  const stop = port.more?.search();
  await later(1500);
  const paired = port.more?.pair('phone');
  port.more?.answer(false);
  await paired;
  expect(port.state().devices.some(({ id }) => id === 'phone')).toBe(false);
  stop?.();
});

it('shows only the settings that a device has and that mean something now', () => {
  const change = vi.fn();
  const listening = (value: string) =>
    ({ id: 'listening', kind: 'choice', value, options: ['off', 'ambient', 'cancel'] }) as const;
  const level = { id: 'ambientLevel', kind: 'level', value: 3, min: 0, max: 20 } as const;
  const strange = { id: 'something', kind: 'switch', value: true } as const;
  const off = screen(
    <DeviceSettings settings={[listening('off'), level, strange]} change={change} />,
  );
  expect(off.root.textContent).toContain('Noise Control');
  expect(off.root.textContent).not.toContain('Ambient Sound Level');
  expect(off.root.textContent).not.toContain('something');
  off.close();
  const on = screen(<DeviceSettings settings={[listening('ambient'), level]} change={change} />);
  expect(on.root.textContent).toContain('Ambient Sound Level');
  on.close();
  const none = screen(<DeviceSettings settings={[strange]} change={change} />);
  expect(none.root.textContent).toBe('');
  none.close();
});

it('changes a setting only to a value of its kind', () => {
  const port = createMockBluetooth();
  const value = () => port.state().devices[0]?.settings?.find(({ id }) => id === 'conversation');
  port.more?.change('phones', 'conversation', 'loud');
  expect(value()?.value).toBe(true);
  port.more?.change('phones', 'conversation', false);
  expect(value()?.value).toBe(false);
});

it('knows which names and codes a device can take', () => {
  expect([nameFits('  '), nameFits('Навушники'), nameFits('я'.repeat(125))]).toEqual([
    false,
    true,
    false,
  ]);
  expect([codeFits(''), codeFits('0000'), codeFits('1'.repeat(17))]).toEqual([false, true, false]);
});
