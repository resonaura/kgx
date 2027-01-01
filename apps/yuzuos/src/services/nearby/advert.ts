/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomBytes } from 'node:crypto';
import { Variant, type DBusConnection } from '@kgx/platform-desktop';
import { fields, Service } from '../bus.js';

const PATH = '/org/yuzuos/NearbyAdvert';
const MANAGER = 'org.bluez.LEAdvertisingManager1';
const APPLE = 0x004c;
/** Without an account there is nothing to tell of the person: only that someone wants to share. */
const AIR = [0x05, 0x12, ...Array<number>(8).fill(0), 0x01, ...Array<number>(8).fill(0), 0];
const GOOGLE = '0000fe2c-0000-1000-8000-00805f9b34fb';
const QUICK = [0xfc, 0x12, 0x8e, 0x01, 0x42, ...Array<number>(9).fill(0)];

/**
 * Says over Bluetooth that someone here wants to share. Devices nearby save their batteries and
 * only show themselves in the network when they hear that.
 */
export async function advertise(
  bus: DBusConnection,
  report: (message: string) => void,
): Promise<() => void> {
  const service = new Service(bus, 'org.bluez');
  const [all] = await service.call('/', 'org.freedesktop.DBus.ObjectManager.GetManagedObjects');
  const adapter = Object.entries(fields(all)).find(([, faces]) => MANAGER in fields(faces))?.[0];
  if (adapter === undefined) return () => undefined;
  const adverts = [
    {
      path: `${PATH}/air`,
      face: { key: 'ManufacturerData', signature: 'a{qv}', id: APPLE, bytes: AIR },
    },
    {
      path: `${PATH}/quick`,
      face: {
        key: 'ServiceData',
        signature: 'a{sv}',
        id: GOOGLE,
        bytes: [...QUICK, ...randomBytes(10)],
      },
    },
  ];
  const stops: (() => void)[] = [];
  for (const { path, face } of adverts) {
    const unexport = bus.export(path, {
      name: 'org.bluez.LEAdvertisement1',
      methods: { Release: { in: '', out: '', call: () => [] } },
      properties: {
        Type: { signature: 's', get: () => 'broadcast' },
        [face.key]: {
          signature: face.signature,
          get: () => new Map([[face.id, new Variant('ay', face.bytes)]]),
        },
      },
    });
    try {
      await service.call(adapter, `${MANAGER}.RegisterAdvertisement`, 'oa{sv}', [path, new Map()]);
      stops.push(() => {
        service
          .call(adapter, `${MANAGER}.UnregisterAdvertisement`, 'o', [path])
          .catch((error: unknown) => report(`Bluetooth: ${String(error)}`))
          .finally(unexport);
      });
    } catch (error) {
      unexport();
      report(`Bluetooth: ${String(error)}`);
    }
  }
  return () => stops.forEach((stop) => stop());
}
