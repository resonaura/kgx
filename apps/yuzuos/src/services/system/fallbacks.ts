/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopPorts, SettingsPort } from '@kgx/desktop';
import type { DBusConnection } from '@kgx/platform-desktop';
import type { Compositor } from '@kgx/spaces';
import { bundles as searchBundles } from '@kgx/yuzu-search';
import { ownerOf, programEnv } from '../../apps/port.js';
import type { Program } from '@kgx/yuzu-registry';
import { appIdOf } from '../../programs/names.js';
import { absent } from '../absent.js';
import { tellEnvironment } from '../environment.js';
import { lookOf } from '../look.js';
import type { Notices } from '../notices.js';
import { openLookPortal } from '../portal.js';
import type { LinuxPrivacyStack } from '../privacy/index.js';

export const privacyPortsOf = (
  stack: LinuxPrivacyStack | null,
): Pick<DesktopPorts, 'privacy' | 'mediaPrivacy' | 'audioFx' | 'cameraFx'> =>
  stack
    ? {
        privacy: stack.privacy,
        mediaPrivacy: stack.mediaPrivacy,
        audioFx: stack.audioFx,
        cameraFx: stack.cameraFx,
      }
    : {};

const nothing = (): void => undefined;

export const makeBundleSearch = (
  programs: () => readonly Program[],
  ask: Parameters<typeof searchBundles>[0]['ask'],
  open: Parameters<typeof searchBundles>[0]['open'],
) =>
  searchBundles({
    programs: () =>
      programs().flatMap(({ id, name, manifest }) =>
        manifest && manifest.search.length > 0 ? [{ id, name, words: manifest.search }] : [],
      ),
    ask,
    open,
  });

export const makeAppOwner =
  (programs: () => readonly Program[]) =>
  (appId: string | undefined): string =>
    ownerOf(programs(), {
      id: 0,
      kind: 'wayland',
      appId,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      focused: false,
      minimized: false,
      maximized: false,
      fullscreen: false,
      wantsFrame: false,
    });

export const makeClockRing =
  (notices: Notices | null | undefined, launch: (id: string) => void) =>
  ({ title }: { readonly title: string }): void =>
    void notices?.tell({
      appId: appIdOf('clock'),
      appName: 'Clock',
      title,
      body: 'The time is up.',
      critical: true,
      open: () => launch(appIdOf('clock')),
    });

export const absentWifi = (): DesktopPorts['wifi'] => ({
  ...absent({ available: false, enabled: false, networks: [] }),
  enable: nothing,
  connect: nothing,
});

export const absentBluetooth = (): DesktopPorts['bluetooth'] => ({
  ...absent({ available: false, enabled: false, devices: [] }),
  enable: nothing,
  connect: nothing,
});

export const absentBattery = (): DesktopPorts['battery'] => ({
  ...absent({ available: false, level: 0, charging: false, plugged: true }),
  setLowPower: nothing,
});

export const absentDisplay = (): DesktopPorts['display'] => ({
  ...absent({}),
  setBrightness: nothing,
});

export const absentNotifications = (): DesktopPorts['notifications'] => ({
  ...absent([]),
  open: nothing,
  dismiss: nothing,
  act: nothing,
});

export function attachSessionPortals(options: {
  readonly session: DBusConnection;
  readonly port: SettingsPort;
  readonly compositor: Compositor;
  readonly nested: boolean;
  readonly stops: (() => void)[];
  readonly attempt: <T>(name: string, fn: () => Promise<T>) => Promise<T | null>;
}): void {
  const { session, port, compositor, nested, stops, attempt } = options;
  void attempt('The look for other programs', () =>
    openLookPortal({
      bus: session,
      state: () => lookOf(port.state().wishes),
      subscribe: port.subscribe,
    }),
  ).then((stop) => stop && stops.push(stop));
  if (nested) return;
  const tell = (): void => {
    const { socket, display } = compositor.state();
    if (socket === undefined) return;
    leaveSocket();
    void attempt('The environment of services', () =>
      tellEnvironment(session, programEnv({}, socket, display)),
    );
  };
  const leaveSocket = compositor.subscribe(tell);
  stops.push(leaveSocket);
  tell();
}
