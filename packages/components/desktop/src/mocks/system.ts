/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ReactNode } from 'react';
import type {
  BarMenu,
  BatteryState,
  BluetoothState,
  DisplayState,
  InputSource,
  ShellNotification,
  SoundState,
  WifiState,
} from '@kgx/shell';
import { createFakeCompositor, type FakeCompositor } from '@kgx/spaces/fake';
import type { AppsState, DesktopPorts, SessionEnd, StorePort } from '../core/ports.js';
import { PROGRAMS } from '../programs/catalogue.js';
import { LayeredIcons } from '../programs/icons.js';
import { createValue } from '../core/value.js';

export interface MockSystem {
  readonly ports: DesktopPorts;
  /** The compositor, for keys and for programs that do something by themselves. */
  readonly compositor: FakeCompositor;
  readonly notify: (note: Omit<ShellNotification, 'id' | 'appName'>) => string;
}

export interface MockOptions {
  /** What a window shows. */
  readonly content: (id: number, app: string, system: MockSystem) => ReactNode;
  /** How long a program takes to open its window. */
  readonly startMs?: number;
  readonly store?: StorePort;
  /** The menus of a program between its first one and that of its windows. */
  readonly menus?: (app: string) => readonly BarMenu[] | undefined;
  readonly onEnd?: (how: SessionEnd) => void;
}

const WIFI: WifiState = {
  available: true,
  enabled: true,
  networks: [
    { id: 'home', name: 'Home', strength: 86, known: true, secure: true, connected: true },
    { id: 'work', name: 'Workshop', strength: 52, known: true, secure: true },
    { id: 'cafe', name: 'Corner Cafe', strength: 34 },
    { id: 'phone', name: 'Phone', strength: 70, hotspot: true, secure: true },
  ],
};
const BLUETOOTH: BluetoothState = {
  available: true,
  enabled: true,
  devices: [
    { id: 'phones', name: 'Headphones', kind: 'audio', connected: true, detail: '80%' },
    { id: 'keys', name: 'Keyboard', kind: 'keyboard' },
  ],
};
const SOUND: SoundState = {
  available: true,
  volume: 55,
  muted: false,
  outputs: [
    { id: 'speakers', name: 'Speakers', selected: true },
    { id: 'phones', name: 'Headphones' },
  ],
};
const BATTERY: BatteryState = {
  available: true,
  level: 72,
  charging: false,
  plugged: false,
  lowPower: false,
  detail: '4 hours left',
};
const SOURCES: readonly InputSource[] = [
  { id: 'us', name: 'ABC', short: 'A', selected: true },
  { id: 'ua', name: 'Ukrainian', short: 'UA' },
];

/** Runs as long as the shell, as the program that the desktop belongs to. */
const HOME = 'files';

const pick = <Item extends { readonly id: string }>(items: readonly Item[], id: string) =>
  items.map((item) => ({ ...item, selected: item.id === id }));

/** The arrangement stays in memory: a new page begins afresh. */
export function createMemoryStore(): StorePort {
  let kept: string | null = null;
  return {
    load: () => kept,
    save: (text) => {
      kept = text;
    },
  };
}

/** A whole system that is not there: every service answers at once and changes nothing outside. */
export function createMockSystem({
  content,
  startMs = 260,
  store = createMemoryStore(),
  menus = () => undefined,
  onEnd = () => undefined,
}: MockOptions): MockSystem {
  const compositor = createFakeCompositor({ width: 1440, height: 900 });
  const wifi = createValue(WIFI);
  const bluetooth = createValue(BLUETOOTH);
  const sound = createValue(SOUND);
  const battery = createValue(BATTERY);
  const display = createValue<DisplayState>({ brightness: 80 });
  const input = createValue(SOURCES);
  const notes = createValue<readonly ShellNotification[]>([]);
  const apps = createValue<AppsState>({ installed: PROGRAMS, running: [HOME] });
  const icons = new LayeredIcons();
  let next = 0;

  const open = (id: string): void => {
    const app = PROGRAMS.find((other) => other.id === id);
    if (!app) return;
    const many = compositor.state().windows.filter(({ appId }) => appId === id).length;
    const { width, height, limits, ownTitle } = app;
    compositor.open({
      appId: id,
      title: many === 0 ? app.title : `${app.title} ${many + 1}`,
      width,
      height,
      wantsFrame: ownTitle === undefined,
      ...limits,
    });
  };
  const dismiss = (id: string): void =>
    notes.set((state) => state.filter((note) => note.id !== id));

  const system: MockSystem = {
    compositor,
    notify: (note) => {
      next += 1;
      const id = `note-${next}`;
      const appName = PROGRAMS.find((app) => app.id === note.appId)?.name ?? note.appId;
      notes.set((state) => [{ time: 'now', ...note, id, appName }, ...state]);
      return id;
    },
    ports: {
      windows: {
        ...compositor,
        content: (id) => {
          const app = compositor.state().windows.find((window) => window.id === id)?.appId;
          return app === undefined ? null : content(id, app, system);
        },
        gripOf: (id) => {
          const app = compositor.state().windows.find((window) => window.id === id)?.appId;
          return PROGRAMS.find((other) => other.id === app)?.ownTitle ?? 0;
        },
      },
      apps: {
        ...apps,
        ownerOf: ({ appId }) => appId ?? 'unknown',
        icon: (id, look) => icons.get(id, look),
        launch: (id) => {
          const runs = apps.state().running.includes(id);
          if (!runs) apps.set((state) => ({ ...state, running: [...state.running, id] }));
          setTimeout(
            () => {
              if (apps.state().running.includes(id)) open(id);
            },
            runs ? 0 : startMs,
          );
        },
        desktopApp: HOME,
        quit: (id) => {
          if (id === HOME) return;
          for (const window of compositor.state().windows) {
            if (window.appId === id) compositor.close(window.id);
          }
          apps.set((state) => ({
            ...state,
            running: state.running.filter((other) => other !== id),
          }));
        },
        menus: (id) =>
          menus(id) ?? [
            {
              id: 'file',
              label: 'File',
              items: [{ label: 'New Window', onSelect: () => system.ports.apps.launch(id) }],
            },
          ],
      },
      wifi: {
        ...wifi,
        enable: (enabled) => wifi.set((state) => ({ ...state, enabled })),
        connect: (id) =>
          wifi.set((state) => ({
            ...state,
            networks: state.networks.map((network) => ({
              ...network,
              connected: network.id === id && network.connected !== true,
              known: network.known === true || network.id === id,
            })),
          })),
      },
      bluetooth: {
        ...bluetooth,
        enable: (enabled) => bluetooth.set((state) => ({ ...state, enabled })),
        connect: (id, connected) =>
          bluetooth.set((state) => ({
            ...state,
            devices: state.devices.map((device) =>
              device.id === id ? { ...device, connected } : device,
            ),
          })),
      },
      sound: {
        ...sound,
        setVolume: (volume) => sound.set((state) => ({ ...state, volume })),
        mute: (muted) => sound.set((state) => ({ ...state, muted })),
        select: (id) => sound.set((state) => ({ ...state, outputs: pick(state.outputs, id) })),
      },
      battery: {
        ...battery,
        setLowPower: (lowPower) => battery.set((state) => ({ ...state, lowPower })),
      },
      display: {
        ...display,
        setBrightness: (brightness) => display.set(() => ({ brightness })),
      },
      input: { ...input, select: (id) => input.set((state) => pick(state, id)) },
      notifications: {
        ...notes,
        open: (id) => {
          const note = notes.state().find((other) => other.id === id);
          dismiss(id);
          if (note) system.ports.apps.launch(note.appId);
        },
        dismiss,
        act: dismiss,
      },
      session: { can: ['sleep', 'restart', 'shut-down', 'lock', 'log-out'], end: onEnd },
      store,
    },
  };
  return system;
}
