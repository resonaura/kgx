/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type BluetoothPort } from '@kgx/desktop';
import type { BluetoothDevice, BluetoothState, Charge } from '@kgx/shell';
import { Variant } from '@kgx/platform-desktop';
import { fields, number, text, texts, type Properties, type Service } from '../bus.js';
import { ABILITY, AGENT_PATH, createAgent } from './agent.js';
import { kernelCharges } from './charge.js';
import type { HeadsetState } from './headset.js';
import type { HeadsetDevice, Headsets } from './headsets.js';
import { kindOf, modelOf } from './models.js';

const ADAPTER = 'org.bluez.Adapter1';
const DEVICE = 'org.bluez.Device1';
const BATTERY = 'org.bluez.Battery1';
const AGENTS = 'org.bluez.AgentManager1';
const OBJECTS = 'org.freedesktop.DBus.ObjectManager';

/** BlueZ gives a person a minute to answer a device. */
const PAIR_MS = 70_000;

/** A device that has no name says its address with strokes, which tells a person nothing. */
const named = (device: Properties): boolean => text(device.Name) !== '';

function deviceOf(
  id: string,
  faces: Properties,
  charges: ReadonlyMap<string, Charge>,
  busy: boolean,
  headset: HeadsetState | undefined,
): BluetoothDevice {
  const device = fields(faces[DEVICE]);
  const address = text(device.Address);
  const level = fields(faces[BATTERY]).Percentage;
  const whole: Charge | undefined =
    charges.get(address.toLowerCase()) ?? (typeof level === 'number' ? { level } : undefined);
  const { kind, ...model } = modelOf(text(device.Modalias));
  return {
    id,
    name: text(device.Alias) || address,
    connected: device.Connected === true,
    kind: kind ?? kindOf(text(device.Icon), number(device.Class)),
    ...model,
    ...(address === '' ? {} : { address }),
    // Headphones that speak know more of themselves than Bluetooth does.
    ...(headset?.charge ? { charge: headset.charge } : whole ? { charge: { whole } } : {}),
    ...(headset?.version === undefined ? {} : { version: headset.version }),
    ...(headset && headset.settings.length > 0 ? { settings: headset.settings } : {}),
    ...(busy ? { busy } : {}),
  };
}

/** The devices that can be spoken with: paired, connected, and with all of their services known. */
const headsetsIn = (known: ReadonlyMap<string, Properties>): readonly HeadsetDevice[] =>
  [...known].flatMap(([id, faces]) => {
    const device = fields(faces[DEVICE]);
    return device.Paired === true && device.Connected === true && device.ServicesResolved !== false
      ? {
          id,
          address: text(device.Address),
          modalias: text(device.Modalias),
          services: texts(device.UUIDs),
        }
      : [];
  });

const byName = (a: BluetoothDevice, b: BluetoothDevice): number => a.name.localeCompare(b.name);

export interface BluetoothOptions {
  /** Where the kernel tells of batteries. */
  readonly power?: string;
  /** Those that speak a language of their own. This stops them when it stops. */
  readonly headsets?: Headsets;
}

/** Bluetooth by BlueZ: the first adapter, the devices that it knows and those that are near. */
export async function openBluetooth(
  service: Service,
  report: (message: string) => void,
  { power, headsets }: BluetoothOptions = {},
): Promise<{ readonly port: BluetoothPort; readonly stop: () => void }> {
  const state = createValue<BluetoothState>({ available: false, enabled: false, devices: [] });
  const tell = (error: unknown): void => report(`Bluetooth: ${String(error)}`);
  const busy = new Set<string>();
  let adapter = '';
  let searches = 0;
  let looking = false;
  let introduced = false;
  let asking: BluetoothState['asking'];
  let known: ReadonlyMap<string, Properties> = new Map();
  let charges: ReadonlyMap<string, Charge> = new Map();
  const deviceAt = (id: string): Properties => fields(known.get(id)?.[DEVICE]);

  const agent = createAgent({
    nameOf: (id) => text(deviceAt(id).Alias) || text(deviceAt(id).Address),
    released: () => {
      introduced = false;
      looking = false;
    },
    trusted: (id) => deviceAt(id).Paired === true,
    show: (question) => {
      asking = question;
      state.set(({ asking: _asking, ...now }) => (question ? { ...now, asking: question } : now));
    },
  });

  const unexport = service.bus.export(AGENT_PATH, agent.face);
  /** Again for each run of the service, which forgets who answers it. */
  const introduce = async (): Promise<void> => {
    introduced = true;
    await service.call('/org/bluez', `${AGENTS}.RegisterAgent`, 'os', [AGENT_PATH, ABILITY]);
    await service.call('/org/bluez', `${AGENTS}.RequestDefaultAgent`, 'o', [AGENT_PATH]);
  };

  /** Tells what is known now, and whether the radio is on. */
  const publish = (): boolean => {
    const all = [...known];
    const found = all.find(([, faces]) => ADAPTER in faces);
    adapter = found?.[0] ?? '';
    const radio = fields(found?.[1][ADAPTER]);
    const enabled = radio.Powered === true;
    const paired: BluetoothDevice[] = [];
    const nearby: BluetoothDevice[] = [];
    for (const [id, faces] of all) {
      if (!(DEVICE in faces)) continue;
      const device = fields(faces[DEVICE]);
      const one = deviceOf(id, faces, charges, busy.has(id), headsets?.stateOf(id));
      if (device.Paired === true) paired.push(one);
      else if (searches > 0 && named(device) && 'RSSI' in device) nearby.push(one);
    }
    const adapterName = text(radio.Alias) || text(radio.Name);
    const adapterAddress = text(radio.Address);
    const modalias = text(radio.Modalias);
    const version = /d([0-9a-fA-F]{4})/.exec(modalias)?.[1];
    const hasMeta = adapterAddress !== '' || typeof radio.Discoverable === 'boolean';
    state.set(() => ({
      available: found !== undefined,
      enabled,
      devices: paired.toSorted(byName),
      ...(searches > 0 && enabled ? { nearby: nearby.toSorted(byName) } : {}),
      ...(radio.Discovering === true && searches > 0 ? { searching: true } : {}),
      ...(radio.Discoverable === true ? { visible: adapterName } : {}),
      ...(hasMeta && adapterName ? { adapterName } : {}),
      ...(adapterAddress ? { address: adapterAddress } : {}),
      ...(version ? { version } : {}),
      ...(typeof radio.Discoverable === 'boolean' ? { discoverable: radio.Discoverable } : {}),
      ...(asking ? { asking } : {}),
    }));
    return enabled;
  };
  const read = async (): Promise<void> => {
    if (!introduced) await introduce().catch(tell);
    const [[objects], now] = await Promise.all([
      service.call('/', `${OBJECTS}.GetManagedObjects`),
      kernelCharges(power),
    ]);
    known = new Map(Object.entries(fields(objects)).map(([id, faces]) => [id, fields(faces)]));
    charges = now;
    const enabled = publish();
    headsets?.follow(headsetsIn(known));
    // The radio may come on, or the service start anew, while a person looks for devices.
    if (!enabled) looking = false;
    else if (searches > 0 && !looking) await look();
  };
  const show = async (on: boolean): Promise<void> => {
    // It is to be seen for as long as the person looks, and not for three minutes.
    if (on) await service.set(adapter, ADAPTER, 'DiscoverableTimeout', new Variant('u', 0));
    await service.set(adapter, ADAPTER, 'Discoverable', new Variant('b', on));
  };
  const look = async (): Promise<void> => {
    looking = true;
    await show(true);
    await service.call(adapter, `${ADAPTER}.StartDiscovery`);
  };
  const rest = async (): Promise<void> => {
    if (!looking || adapter === '') return;
    looking = false;
    await service.call(adapter, `${ADAPTER}.StopDiscovery`);
    await show(false);
  };
  const during = async (id: string, work: () => Promise<unknown>): Promise<void> => {
    busy.add(id);
    const mark = (): void =>
      state.set((now) => ({
        ...now,
        devices: now.devices.map(({ busy: _busy, ...device }) =>
          busy.has(device.id) ? { ...device, busy: true } : device,
        ),
      }));
    mark();
    try {
      await work();
    } finally {
      busy.delete(id);
      mark();
    }
  };

  const deaf = headsets?.subscribe(() => void publish());
  const leave = await service.follow(read, report, [
    [OBJECTS, 'InterfacesAdded'],
    [OBJECTS, 'InterfacesRemoved'],
  ]);
  return {
    stop: () => {
      agent.clear();
      leave();
      deaf?.();
      headsets?.stop();
      rest()
        .then(() => service.call('/org/bluez', `${AGENTS}.UnregisterAgent`, 'o', [AGENT_PATH]))
        .catch(tell)
        .finally(unexport);
    },
    port: {
      state: state.state,
      subscribe: state.subscribe,
      enable: (on) => {
        if (adapter === '') return;
        service.set(adapter, ADAPTER, 'Powered', new Variant('b', on)).catch(tell);
      },
      connect: (id, on) => {
        during(id, () => service.call(id, `${DEVICE}.${on ? 'Connect' : 'Disconnect'}`)).catch(
          tell,
        );
      },
      more: {
        search: () => {
          searches += 1;
          if (searches === 1) read().catch(tell);
          let over = false;
          return () => {
            if (over) return;
            over = true;
            searches -= 1;
            if (searches === 0) rest().then(read).catch(tell);
          };
        },
        pair: async (id) => {
          await service.call(id, `${DEVICE}.Pair`, '', [], PAIR_MS).finally(agent.clear);
          // Without this it would be asked about each time that the device comes back.
          await service.set(id, DEVICE, 'Trusted', new Variant('b', true));
          await service.call(id, `${DEVICE}.Connect`);
        },
        forget: async (id) => {
          await service.call(adapter, `${ADAPTER}.RemoveDevice`, 'o', [id]);
        },
        rename: (id, name) => service.set(id, DEVICE, 'Alias', new Variant('s', name)),
        answer: agent.answer,
        change: (id, setting, value) => headsets?.change(id, setting, value),
      },
    },
  };
}
