/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type WifiPort } from '@kgx/desktop';
import { mergeNetworks, type WifiNetwork, type WifiState } from '@kgx/shell';
import { Variant } from '@kgx/platform-desktop';
import { fields, number, text, texts, type Service } from './bus.js';

const ROOT = '/org/freedesktop/NetworkManager';
const NM = 'org.freedesktop.NetworkManager';
const WIFI_DEVICE = 2;

const nameOf = (ssid: unknown): string =>
  Array.isArray(ssid) ? Buffer.from(ssid.map(number)).toString('utf8') : '';

/** What is saved of a network: its name, and where its settings are. */
async function savedNetworks(service: Service): Promise<ReadonlyMap<string, string>> {
  const [list] = await service.call(`${ROOT}/Settings`, `${NM}.Settings.ListConnections`);
  const saved = new Map<string, string>();
  for (const path of texts(list)) {
    const [settings] = await service.call(path, `${NM}.Settings.Connection.GetSettings`);
    const name = nameOf(fields(fields(settings)['802-11-wireless']).ssid);
    if (name !== '') saved.set(name, path);
  }
  return saved;
}

/** Wi-Fi by NetworkManager. */
export async function openWifi(
  service: Service,
  report: (message: string) => void,
): Promise<{ readonly port: WifiPort; readonly stop: () => void }> {
  const state = createValue<WifiState>({ available: false, enabled: false, networks: [] });
  let device = '';
  let saved: ReadonlyMap<string, string> = new Map();

  const read = async (): Promise<void> => {
    const [devices] = await service.call(ROOT, `${NM}.GetDevices`);
    device = '';
    for (const path of texts(devices)) {
      const { DeviceType } = await service.properties(path, `${NM}.Device`);
      if (number(DeviceType) === WIFI_DEVICE) {
        device = path;
        break;
      }
    }
    if (device === '') {
      state.set(() => ({ available: false, enabled: false, networks: [] }));
      return;
    }
    const enabled = (await service.properties(ROOT, NM)).WirelessEnabled === true;
    const wireless = await service.properties(device, `${NM}.Device.Wireless`);
    saved = await savedNetworks(service);
    const points = await Promise.all(
      texts(wireless.AccessPoints).map(async (path): Promise<WifiNetwork> => {
        const point = await service.properties(path, `${NM}.AccessPoint`);
        const name = nameOf(point.Ssid);
        return {
          id: path,
          name,
          strength: number(point.Strength),
          connected: path === text(wireless.ActiveAccessPoint),
          known: saved.has(name),
          secure: number(point.WpaFlags) !== 0 || number(point.RsnFlags) !== 0,
        };
      }),
    );
    state.set(() => ({ available: true, enabled, networks: enabled ? mergeNetworks(points) : [] }));
  };

  const connect = async (id: string): Promise<void> => {
    const network = state.state().networks.find((entry) => entry.id === id);
    if (!network || network.connected) return;
    const known = saved.get(network.name);
    if (known !== undefined) {
      await service.call(ROOT, `${NM}.ActivateConnection`, 'ooo', [known, device, id]);
    } else if (network.secure) {
      throw new Error(`${network.name} needs a password, which this shell cannot ask for yet.`);
    } else {
      await service.call(ROOT, `${NM}.AddAndActivateConnection`, 'a{sa{sv}}oo', [
        new Map(),
        device,
        id,
      ]);
    }
  };

  const stop = await service.follow(read, report, [
    [`${NM}.Device.Wireless`, 'AccessPointAdded'],
    [`${NM}.Device.Wireless`, 'AccessPointRemoved'],
  ]);
  const tell = (error: unknown): void => report(`Wi-Fi: ${String(error)}`);
  return {
    stop,
    port: {
      state: state.state,
      subscribe: state.subscribe,
      enable: (on) =>
        void service.set(ROOT, NM, 'WirelessEnabled', new Variant('b', on)).catch(tell),
      connect: (id) => void connect(id).catch(tell),
    },
  };
}
