/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isNativeYuzuRuntime, speaksWithApple, type BluetoothPort } from '@kgx/desktop';
import {
  AppleDevices,
  GoogleBridgeProvider,
  LocatorApp,
  LocatorSession,
  locatorMenus,
  NativeAppleLocatorProvider,
  YuzuFinddProvider,
} from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { stateFile, systemFolder } from '../../src/apps/folders.js';
import { provideMaps } from '../../src/host/maps.js';
import { shareMenus } from '../../src/host/menus.js';
import { settingsFrom } from '../../src/host/settings.js';
import { openApple } from '../../src/services/apple/account.js';
import { appleAuthdBinaryPath, createAppleAuthdClient } from '../../src/services/apple/daemon.js';
import { openBluetooth } from '../../src/services/bluetooth/manager.js';
import { Service, systemBus } from '../../src/services/bus.js';
import { createLinuxFinddRpc } from '../../src/services/locator/findd.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`Locator: ${String(error)}`);
const BLUEZ = 'org.bluez';

const connected = (port: BluetoothPort): string =>
  port
    .state()
    .devices.map((one) => `${one.id}${one.connected ? '+' : ''}`)
    .join();

/** Paired devices; `changed` is called when one comes or goes. */
function followDevices(changed: () => void) {
  let port: BluetoothPort | undefined;
  let stop: (() => void) | undefined;
  let over = false;
  const open = async (): Promise<void> => {
    const bus = await systemBus();
    if (over || !(await bus.hasOwner(BLUEZ))) return bus.close();
    const found = await openBluetooth(new Service(bus, BLUEZ), report);
    stop = found.stop;
    if (over) return found.stop();
    port = found.port;
    let before = '';
    const look = (): void => {
      const now = connected(found.port);
      if (now === before) return;
      before = now;
      changed();
    };
    look();
    found.port.subscribe(look);
  };
  if (process.platform === 'linux') open().catch(report);
  return {
    devices: () => port?.state().devices ?? [],
    stop: () => {
      over = true;
      stop?.();
    },
  };
}

export default defineProgram({
  start: ({ desktop, host, resources }) => {
    provideMaps(resources);
    const folder = dirname(stateFile(process.env));
    const bluetooth = followDevices(() => void session.refresh().catch(report));
    const rpc = createLinuxFinddRpc({
      devices: bluetooth.devices,
      store: openStore(join(folder, 'locator-seen.json'), report),
      report,
    });
    const settings = settingsFrom(desktop, report);
    const apple = openApple(process.env, report, { id: 'findMy', wishes: settings });
    const hereUrl: string | undefined = import.meta.url;
    const authdBinary =
      systemFolder(process.env, 'dist/apple/yuzu-apple-authd') ??
      (hereUrl ? appleAuthdBinaryPath(resolve(dirname(fileURLToPath(hereUrl)), '../..')) : '');
    const authdRpc = createAppleAuthdClient({ binaryPath: authdBinary, env: process.env, report });
    const webApple = new AppleDevices(apple.account);
    const appleProvider = isNativeYuzuRuntime()
      ? new NativeAppleLocatorProvider(authdRpc, webApple)
      : webApple;
    const session: LocatorSession = new LocatorSession({
      storage: openStore(join(folder, 'locator.json'), report),
      providers: [new YuzuFinddProvider(rpc), appleProvider, new GoogleBridgeProvider(rpc)],
    });
    const useApple = (): void =>
      session.useApple(speaksWithApple(settings.state().wishes.apple, 'findMy'));
    useApple();
    const stops = [
      settings.subscribe(useApple),
      apple.account.follow(() => void session.refresh().catch(report)),
      apple.stop,
      shareMenus(host.applicationMenu, () => locatorMenus(session), [session.subscribe], report),
      bluetooth.stop,
      () => session.dispose(),
    ];
    return {
      render: (window) => <LocatorApp window={window} session={session} />,
      end: async () => stops.forEach((stop) => stop()),
    };
  },
});
