/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BluetoothDevice, BluetoothState, DeviceSetting } from '@kgx/shell';
import type { BluetoothPort } from '../core/ports.js';
import { createValue } from '../core/value.js';

const FOUND_MS = 1400;
const PAIRED_MS = 700;

const EARBUDS: readonly DeviceSetting[] = [
  {
    id: 'listening',
    kind: 'choice',
    value: 'cancel',
    options: ['off', 'ambient', 'adaptive', 'cancel'],
  },
  { id: 'adaptiveLevel', kind: 'level', value: 50, min: 0, max: 100 },
  { id: 'conversation', kind: 'switch', value: true },
  { id: 'personalVolume', kind: 'switch', value: false },
  { id: 'earDetection', kind: 'switch', value: true },
  { id: 'microphone', kind: 'choice', value: 'auto', options: ['auto', 'left', 'right'] },
  { id: 'chimeVolume', kind: 'level', value: 70, min: 0, max: 100 },
];
const HEADPHONES: readonly DeviceSetting[] = [
  { id: 'listening', kind: 'choice', value: 'ambient', options: ['off', 'ambient', 'cancel'] },
  { id: 'ambientLevel', kind: 'level', value: 12, min: 0, max: 20 },
  { id: 'voiceFocus', kind: 'switch', value: false },
];
const PAIRED: readonly BluetoothDevice[] = [
  {
    id: 'phones',
    name: 'Headphones',
    kind: 'earbuds',
    connected: true,
    address: '2C:76:00:74:36:1C',
    version: '6F21',
    charge: {
      left: { level: 80 },
      right: { level: 75 },
      case: { level: 46, charging: true },
    },
    settings: EARBUDS,
  },
  {
    id: 'studio',
    name: 'Studio Headphones',
    kind: 'headphones',
    address: 'E8:9E:13:A8:C3:9D',
    version: '1.0.0',
    charge: { whole: { level: 62 } },
    settings: HEADPHONES,
  },
  {
    id: 'keys',
    name: 'Keyboard',
    kind: 'keyboard',
    address: '04:DB:56:DA:87:16',
    version: '0.5.0',
  },
  {
    id: 'pad',
    name: 'Game Controller',
    kind: 'gamepad',
    connected: true,
    address: '44:16:22:0C:01:80',
    charge: { whole: { level: 55 } },
  },
];
/** What is around, and what each of them asks before it pairs. */
const AROUND: readonly (BluetoothDevice & { readonly code?: string })[] = [
  { id: 'speaker', name: 'Kitchen Speaker', kind: 'speaker' },
  { id: 'mouse', name: 'Travel Mouse', kind: 'mouse' },
  { id: 'phone', name: 'Phone', kind: 'phone', code: '248 160' },
];

/** Bluetooth that is not there: what is near it is found, asks and pairs as it would. */
export function createMockBluetooth(): BluetoothPort {
  const value = createValue<BluetoothState>({
    available: true,
    enabled: true,
    devices: PAIRED,
    adapterName: 'YuzuOS',
    address: '02:00:5E:10:00:62',
    version: '5.79',
    discoverable: false,
  });
  let finding: ReturnType<typeof setTimeout> | undefined;
  let searches = 0;
  let answered: ((yes: boolean) => void) | undefined;
  const edit = (id: string, change: (device: BluetoothDevice) => BluetoothDevice): void =>
    value.set((state) => ({
      ...state,
      devices: state.devices.map((device) => (device.id === id ? change(device) : device)),
    }));
  const quiet = (): void => {
    clearTimeout(finding);
    value.set(({ nearby: _nearby, searching: _searching, visible: _visible, ...state }) => ({
      ...state,
      discoverable: false,
    }));
  };
  const look = (): void => {
    value.set((state) => ({
      ...state,
      searching: true,
      visible: 'YuzuOS',
      discoverable: true,
      nearby: [],
    }));
    clearTimeout(finding);
    finding = setTimeout(() => {
      value.set((state) => ({
        ...state,
        nearby: AROUND.filter(({ id }) => !state.devices.some((device) => device.id === id)).map(
          ({ code: _code, ...device }) => device,
        ),
      }));
    }, FOUND_MS);
  };
  return {
    ...value,
    enable: (enabled) => {
      value.set((state) => ({ ...state, enabled }));
      if (!enabled) quiet();
      else if (searches > 0) look();
    },
    connect: (id, connected) => edit(id, (device) => ({ ...device, connected })),
    more: {
      search: () => {
        searches += 1;
        if (searches === 1 && value.state().enabled) look();
        let over = false;
        return () => {
          if (over) return;
          over = true;
          searches -= 1;
          if (searches === 0) quiet();
        };
      },
      pair: async (id) => {
        const device = AROUND.find((one) => one.id === id);
        if (!device) throw new Error('The device is not near');
        const { code, ...found } = device;
        if (code !== undefined) {
          answered?.(false);
          const yes = await new Promise<boolean>((resolve) => {
            answered = resolve;
            value.set((state) => ({
              ...state,
              asking: { device: device.name, kind: 'compare', code },
            }));
          });
          answered = undefined;
          value.set(({ asking: _asking, ...state }) => state);
          if (!yes) return;
        }
        await new Promise((resolve) => setTimeout(resolve, PAIRED_MS));
        value.set((state) => ({
          ...state,
          devices: [...state.devices, { ...found, connected: true }],
          nearby: (state.nearby ?? []).filter((one) => one.id !== id),
        }));
      },
      forget: async (id) => {
        value.set((state) => ({
          ...state,
          devices: state.devices.filter((device) => device.id !== id),
        }));
        if (searches > 0) look();
      },
      rename: async (id, name) => edit(id, (device) => ({ ...device, name })),
      answer: (yes) => answered?.(yes),
      change: (id, setting, next) =>
        edit(id, (device) => ({
          ...device,
          settings: device.settings?.map((one): DeviceSetting => {
            if (one.id !== setting) return one;
            if (one.kind === 'switch' && typeof next === 'boolean') return { ...one, value: next };
            if (one.kind === 'level' && typeof next === 'number') return { ...one, value: next };
            if (one.kind === 'choice' && typeof next === 'string') return { ...one, value: next };
            return one;
          }),
        })),
    },
  };
}
