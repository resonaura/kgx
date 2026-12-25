/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type BluetoothPort } from '@kgx/desktop';
import type { BluetoothDevice, BluetoothState } from '@kgx/shell';
import { Variant } from '@kgx/platform-desktop';
import { fields, text, type Service } from './bus.js';

const ADAPTER = 'org.bluez.Adapter1';
const DEVICE = 'org.bluez.Device1';
const OBJECTS = 'org.freedesktop.DBus.ObjectManager';

function kindOf(icon: string): BluetoothDevice['kind'] {
  if (icon.startsWith('audio-')) return 'audio';
  if (icon === 'input-keyboard') return 'keyboard';
  if (icon === 'phone') return 'phone';
  return icon === 'computer' ? 'computer' : 'other';
}

/** Bluetooth by BlueZ: the first adapter, and the devices that are paired. */
export async function openBluetooth(
  service: Service,
  report: (message: string) => void,
): Promise<{ readonly port: BluetoothPort; readonly stop: () => void }> {
  const state = createValue<BluetoothState>({ available: false, enabled: false, devices: [] });
  let adapter = '';
  const read = async (): Promise<void> => {
    const [objects] = await service.call('/', `${OBJECTS}.GetManagedObjects`);
    const all = Object.entries(fields(objects));
    const found = all.find(([, faces]) => ADAPTER in fields(faces));
    adapter = found?.[0] ?? '';
    const devices = all.flatMap(([id, faces]): readonly BluetoothDevice[] => {
      const device = fields(fields(faces)[DEVICE]);
      if (device.Paired !== true) return [];
      const battery = fields(fields(faces)['org.bluez.Battery1']).Percentage;
      return [
        {
          id,
          name: text(device.Alias) || text(device.Address),
          connected: device.Connected === true,
          kind: kindOf(text(device.Icon)),
          ...(typeof battery === 'number' ? { detail: `${battery}%` } : {}),
        },
      ];
    });
    state.set(() => ({
      available: found !== undefined,
      enabled: fields(fields(found?.[1])[ADAPTER]).Powered === true,
      devices: devices.toSorted((a, b) => a.name.localeCompare(b.name)),
    }));
  };
  const stop = await service.follow(read, report, [
    [OBJECTS, 'InterfacesAdded'],
    [OBJECTS, 'InterfacesRemoved'],
  ]);
  const tell = (error: unknown): void => report(`Bluetooth: ${String(error)}`);
  return {
    stop,
    port: {
      state: state.state,
      subscribe: state.subscribe,
      enable: (on) => {
        if (adapter === '') return;
        service.set(adapter, ADAPTER, 'Powered', new Variant('b', on)).catch(tell);
      },
      connect: (id, on) =>
        void service.call(id, `${DEVICE}.${on ? 'Connect' : 'Disconnect'}`).catch(tell),
    },
  };
}
