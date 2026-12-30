/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type WifiDetails, type WifiJoin, type WifiPort } from '@kgx/desktop';
import {
  mergeNetworks,
  type CableLink,
  type SavedWifi,
  type WifiDiagnostics,
  type WifiNetwork,
  type WifiState,
} from '@kgx/shell';
import { Variant } from '@kgx/platform-desktop';
import { fields, number, plain, text, texts, type Properties, type Service } from '../bus.js';
import {
  addressOf,
  nameOf,
  PROTECTION,
  savedSecurity,
  securityOf,
  settingsOf,
  WIRELESS,
  withAddress,
  withAutoJoin,
  type RawSettings,
} from './settings.js';

const ROOT = '/org/freedesktop/NetworkManager';
const NM = 'org.freedesktop.NetworkManager';
const SETTINGS = `${NM}.Settings.Connection`;
const CABLE_DEVICE = 1;
const WIFI_DEVICE = 2;
/** `NM_DEVICE_STATE_ACTIVATED`. */
const ACTIVATED = 100;
/** `NMActiveConnectionState`. */
const ACTIVE = { in: 2, gone: 4 } as const;
const JOIN_MS = 45_000;
const LOOK_MS = 400;
/** A device that finds nothing new does not say so. */
const SCAN_MS = 12_000;

interface Saved extends SavedWifi {
  readonly path: string;
}

/** What is saved of each network, and where. */
async function savedNetworks(service: Service): Promise<ReadonlyMap<string, Saved>> {
  const [list] = await service.call(`${ROOT}/Settings`, `${NM}.Settings.ListConnections`);
  const saved = new Map<string, Saved>();
  for (const path of texts(list)) {
    const [answer] = await service.call(path, `${SETTINGS}.GetSettings`);
    const settings = fields(answer);
    const name = nameOf(fields(settings[WIRELESS]).ssid);
    if (name === '') continue;
    const autoJoin = fields(settings.connection).autoconnect !== false;
    saved.set(name, { path, name, security: savedSecurity(settings), autoJoin });
  }
  return saved;
}

const isRaw = (value: unknown): value is RawSettings =>
  value instanceof Map &&
  [...value.values()].every(
    (part) => part instanceof Map && [...part.values()].every((one) => one instanceof Variant),
  );

type Addresses = Pick<CableLink, 'ip' | 'router' | 'dns'>;

/** Where a device that is on a network leads. */
async function addressesOf(service: Service, device: Properties): Promise<Addresses> {
  const path = text(device.Ip4Config);
  if (path === '' || path === '/') return {};
  const config = await service.properties(path, `${NM}.IP4Config`);
  const list = (value: unknown): readonly string[] =>
    Array.isArray(value)
      ? value.map((entry) => text(fields(plain(entry)).address)).filter(Boolean)
      : [];
  const [ip] = list(config.AddressData);
  const router = text(config.Gateway);
  return {
    dns: list(config.NameserverData),
    ...(ip ? { ip } : {}),
    ...(router === '' ? {} : { router }),
  };
}

function wifiChannel(mhz: number): string | undefined {
  if (mhz >= 2412 && mhz <= 2472) return `${Math.round((mhz - 2407) / 5)} (2.4 GHz)`;
  if (mhz === 2484) return '14 (2.4 GHz)';
  if (mhz >= 5170 && mhz <= 5885) return `${Math.round((mhz - 5000) / 5)} (5 GHz)`;
  if (mhz >= 5955 && mhz <= 7115) return `${Math.round((mhz - 5950) / 5)} (6 GHz)`;
  return undefined;
}

async function readCable(service: Service, path: string, device: Properties): Promise<CableLink> {
  const { Speed, HwAddress } = await service.properties(path, `${NM}.Device.Wired`);
  const address = text(HwAddress).toLowerCase();
  return {
    name: text(device.Interface),
    ...(number(Speed) > 0 ? { speed: number(Speed) } : {}),
    ...(address === '' ? {} : { address }),
    ...(await addressesOf(service, device)),
  };
}

/** Wi-Fi by NetworkManager, and the cable that may be there instead of it. */
export async function openWifi(
  service: Service,
  report: (message: string) => void,
): Promise<{ readonly port: WifiPort; readonly stop: () => void }> {
  const state = createValue<WifiState>({ available: false, enabled: false, networks: [] });
  let device = '';
  let saved: ReadonlyMap<string, Saved> = new Map();
  let scanned = 0;
  let scan: { readonly from: number; readonly timer: ReturnType<typeof setTimeout> } | undefined;
  const tell = (error: unknown): void => report(`Wi-Fi: ${String(error)}`);

  const scanOver = (): void => {
    clearTimeout(scan?.timer);
    scan = undefined;
    state.set(({ scanning: _scanning, ...now }) => now);
  };

  const read = async (): Promise<void> => {
    const [devices] = await service.call(ROOT, `${NM}.GetDevices`);
    const all = await service.properties(ROOT, NM);
    let radio = '';
    let radioDevice: Properties | undefined;
    let cable: CableLink | undefined;
    for (const path of texts(devices)) {
      const found = await service.properties(path, `${NM}.Device`);
      const type = number(found.DeviceType);
      if (type === WIFI_DEVICE && radio === '') {
        radio = path;
        radioDevice = found;
      } else if (type === CABLE_DEVICE && number(found.State) === ACTIVATED) {
        cable ??= await readCable(service, path, found);
      }
    }
    device = radio;
    // A cable to a printer is no way to the network that the computer is on by radio.
    const wired = text(all.PrimaryConnectionType) === WIRELESS || !cable ? {} : { cable };
    if (device === '') {
      state.set(() => ({ available: false, enabled: false, networks: [], ...wired }));
      return;
    }
    const enabled = all.WirelessEnabled === true;
    const wireless = await service.properties(device, `${NM}.Device.Wireless`);
    const activeApPath = text(wireless.ActiveAccessPoint);
    let activeAp: Properties | undefined;
    saved = await savedNetworks(service);
    const points = await Promise.all(
      texts(wireless.AccessPoints).map(async (path): Promise<WifiNetwork> => {
        const point = await service.properties(path, `${NM}.AccessPoint`);
        const name = nameOf(point.Ssid);
        const security = securityOf(point);
        const connected = path === activeApPath;
        if (connected) activeAp = point;
        return {
          id: path,
          name,
          strength: number(point.Strength),
          connected,
          known: saved.has(name),
          secure: security !== 'none' && security !== 'owe',
          security,
        };
      }),
    );
    scanned = number(wireless.LastScan);
    const address = text(wireless.PermHwAddress) || text(wireless.HwAddress);
    const activeMac = text(wireless.HwAddress).toLowerCase();
    const iface = text(radioDevice?.Interface);
    const ipInfo =
      enabled && activeAp && radioDevice
        ? await addressesOf(service, radioDevice).catch((): Addresses => ({}))
        : {};
    const bssid = text(activeAp?.HwAddress).toLowerCase();
    const channel = activeAp ? wifiChannel(number(activeAp.Frequency)) : undefined;
    const kbps = number(wireless.Bitrate) || (activeAp ? number(activeAp.MaxBitrate) : 0);
    const txRate = kbps > 0 ? Math.round(kbps / 1000) : undefined;
    const diagnostics: WifiDiagnostics = {
      ...(iface ? { interfaceName: iface } : {}),
      ...(ipInfo.ip ? { ip: ipInfo.ip } : {}),
      ...(ipInfo.router ? { router: ipInfo.router } : {}),
      ...(activeMac ? { macAddress: activeMac } : {}),
      ...(bssid ? { bssid } : {}),
      ...(channel ? { channel } : {}),
      ...(txRate !== undefined ? { txRate } : {}),
    };
    state.set(({ asking, scanning }) => ({
      available: true,
      enabled,
      // A network without a name is hidden, and is joined by the name that the person knows.
      networks: enabled ? mergeNetworks(points.filter(({ name }) => name !== '')) : [],
      saved: [...saved.values()].map(({ path: _path, ...network }) => network),
      ...(address === '' ? {} : { address: address.toLowerCase() }),
      ...(Object.keys(diagnostics).length > 0 ? { diagnostics } : {}),
      ...wired,
      ...(asking ? { asking } : {}),
      ...(scanning ? { scanning } : {}),
    }));
    if (scan && scanned > scan.from) scanOver();
  };

  /** Waits until the network has taken the computer in, or has not. */
  const settled = async (active: string): Promise<boolean> => {
    const until = Date.now() + JOIN_MS;
    while (Date.now() < until) {
      const { State } = await service
        .properties(active, `${NM}.Connection.Active`)
        // What has failed is taken away at once.
        .catch((): Properties => ({ State: ACTIVE.gone }));
      if (number(State) === ACTIVE.in) return true;
      if (number(State) === ACTIVE.gone) return false;
      await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
    }
    return false;
  };
  const activate = async (path: string, point = '/'): Promise<boolean> => {
    const [active] = await service.call(ROOT, `${NM}.ActivateConnection`, 'ooo', [
      path,
      device,
      point,
    ]);
    return settled(text(active));
  };
  const remove = (path: string) => service.call(path, `${SETTINGS}.Delete`);
  const pathOf = (name: string): string => {
    const network = saved.get(name);
    if (!network) throw new Error(`${name} is not saved.`);
    return network.path;
  };

  const add = async (wanted: WifiJoin, point = '/'): Promise<void> => {
    const old = saved.get(wanted.name);
    const [path, active] = await service.call(
      ROOT,
      `${NM}.AddAndActivateConnection`,
      'a{sa{sv}}oo',
      [settingsOf(wanted), device, point],
    );
    if (!(await settled(text(active)))) {
      // A password that is wrong would be tried again and again.
      await remove(text(path));
      throw new Error(`${wanted.name} did not take this computer in.`);
    }
    if (old) await remove(old.path);
  };
  const join = async (wanted: WifiJoin): Promise<void> => {
    const near = state.state().networks.find(({ name }) => name === wanted.name);
    await add(wanted, near?.id);
    state.set(({ asking: _asked, ...now }) => now);
  };

  const ask = (network: WifiNetwork, wrong: boolean): void =>
    state.set((now) => ({ ...now, asking: { network, wrong } }));
  const connect = async (id: string): Promise<void> => {
    const network = state.state().networks.find((entry) => entry.id === id);
    if (!network || network.connected) return;
    const { name, security = 'none' } = network;
    const known = saved.get(name);
    if (known) {
      const inside = await activate(known.path, id);
      if (inside) return;
      if (network.secure && known.security !== 'enterprise') ask(network, true);
      else throw new Error(`${name} did not take this computer in.`);
    } else if (security === 'enterprise' || security === 'wep') {
      throw new Error(`${name} has protection that this shell cannot set up.`);
    } else if (network.secure) {
      ask(network, false);
    } else {
      await add({ name, security }, id);
    }
  };

  const change = async (name: string, to: (old: RawSettings) => RawSettings): Promise<void> => {
    const path = pathOf(name);
    // The values are needed with their types, so that all of them can be given back.
    const [settings] = await service.bus.call({
      destination: service.name,
      path,
      interface: SETTINGS,
      member: 'GetSettings',
      signature: '',
      body: [],
    });
    if (!isRaw(settings)) throw new Error(`The settings of ${name} cannot be read.`);
    // Passwords are not among them, and the service keeps those that it is not given.
    await service.call(path, `${SETTINGS}.Update`, 'a{sa{sv}}', [to(settings)]);
  };
  const isHere = (name: string): boolean =>
    state.state().networks.some((network) => network.name === name && network.connected);

  const details = async (name: string): Promise<WifiDetails> => {
    const known = saved.get(name);
    const [answer] = known ? await service.call(known.path, `${SETTINGS}.GetSettings`) : [];
    const privacy = addressOf(fields(answer));
    if (!isHere(name)) return { privacy };
    const { HwAddress } = await service.properties(device, `${NM}.Device.Wireless`);
    const now = await service.properties(device, `${NM}.Device`);
    return {
      privacy,
      address: text(HwAddress).toLowerCase(),
      ...(await addressesOf(service, now)),
    };
  };

  const stop = await service.follow(read, report, [
    [`${NM}.Device.Wireless`, 'AccessPointAdded'],
    [`${NM}.Device.Wireless`, 'AccessPointRemoved'],
    [`${NM}.Settings`, 'NewConnection'],
    [`${NM}.Settings`, 'ConnectionRemoved'],
    [SETTINGS, 'Updated'],
  ]);
  return {
    stop: () => {
      clearTimeout(scan?.timer);
      stop();
    },
    port: {
      state: state.state,
      subscribe: state.subscribe,
      enable: (on) =>
        void service.set(ROOT, NM, 'WirelessEnabled', new Variant('b', on)).catch(tell),
      connect: (id) => void connect(id).catch(tell),
      more: {
        scan: () => {
          if (scan || device === '') return;
          scan = { from: scanned, timer: setTimeout(scanOver, SCAN_MS) };
          state.set((now) => ({ ...now, scanning: true }));
          // The service refuses a second look within seconds, which is no fault.
          service
            .call(device, `${NM}.Device.Wireless.RequestScan`, 'a{sv}', [new Map()])
            .catch(scanOver);
        },
        join,
        dismiss: () => state.set(({ asking: _asked, ...now }) => now),
        leave: () => void service.call(device, `${NM}.Device.Disconnect`).catch(tell),
        forget: async (name) => void (await remove(pathOf(name))),
        setAutoJoin: (name, on) => change(name, (old) => withAutoJoin(old, on)),
        password: async (name) => {
          const [secrets] = await service.call(pathOf(name), `${SETTINGS}.GetSecrets`, 's', [
            PROTECTION,
          ]);
          return text(fields(fields(secrets)[PROTECTION]).psk) || undefined;
        },
        details,
        setPrivacy: async (name, privacy) => {
          await change(name, (old) => withAddress(old, privacy));
          // The address is chosen when the computer joins.
          if (isHere(name)) await activate(pathOf(name));
        },
      },
    },
  };
}
