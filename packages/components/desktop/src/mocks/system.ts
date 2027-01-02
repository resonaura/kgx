/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { MultiVendorGroupEngine } from '../audio/studio.js';
import { createMockNearby } from '../nearby/mock.js';
import { CastSessions } from '../cast/session.js';
import { CompanionBridge, WebDemoCastAdapter } from '../cast/web.js';

import { noteBattery } from './battery.js';
import { pageDisplay } from './colors.js';
import type { ReactNode } from 'react';
import type {
  BarMenu,
  BatteryState,
  DisplayState,
  InputSource,
  ShellNotification,
  SoundState,
} from '@kgx/shell';
import { createFakeCompositor, type FakeCompositor } from '@kgx/spaces/fake';
import type { FileDialogsPort } from '../core/dialogs.js';
import { createSystemDialogs, type SystemDialogsPort } from '../core/system-dialogs.js';
import type { WidgetsPort } from '../widgets/core/types.js';
import type {
  AppQuestion,
  AppsState,
  DesktopPorts,
  SessionEnd,
  StorePort,
  TrashPort,
} from '../core/ports.js';
import { APP_ART } from '../programs/art.js';
import { PROGRAMS } from '../programs/catalogue.js';
import { LayeredIcons } from '../programs/icons.js';
import { LIVE, type LivePart } from '../programs/live.js';
import type { DisplaysPort } from '../core/ports.js';
import { createMockBluetooth } from '../bluetooth/mock.js';
import { createMockContinuityStack } from '../continuity/mock.js';
import { testbenchSoftwareUpdates } from './guests/store.js';
import { createMockWifi } from '../wireless/mock.js';
import { createValue, type Value } from '../core/value.js';
import { LAYOUTS } from '../settings/preferences.js';
import { EXTRA_ART, EXTRAS } from './extras.js';

const ALL = [...PROGRAMS, ...EXTRAS];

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
  /** Opens a program that brings its windows itself; false for one that has none of its own. */
  readonly launch?: (app: string) => boolean;
  /** Gives files and links to a program that runs. */
  readonly onOpen?: (app: string, what: readonly string[]) => void;
  /** Called when the user triggers an action button on a system notification. */
  readonly onNotifyAction?: (note: ShellNotification, action: string) => void;
  /** Called when the user submits an inline Quick Reply from a system notification. */
  readonly onNotifyReply?: (note: ShellNotification, text: string) => void;
  readonly search?: DesktopPorts['search'];
  readonly focus?: DesktopPorts['focus'];
  readonly continuity?: DesktopPorts['continuity'];
  readonly trash?: TrashPort;
  readonly dialogs?: FileDialogsPort;
  readonly systemDialogs?: SystemDialogsPort;
  readonly widgets?: WidgetsPort;
  readonly privacy?: DesktopPorts['privacy'];
  readonly mediaPrivacy?: DesktopPorts['mediaPrivacy'];
  readonly audioFx?: DesktopPorts['audioFx'];
  readonly cameraFx?: DesktopPorts['cameraFx'];
  readonly shortcutsStore?: StorePort;
  readonly captureBackend?: import('../capture/types.js').CaptureBackend;
  readonly captureStore?: StorePort;
  readonly controlsStore?: StorePort;
  /** The battery of the computer itself; without it there is one that only looks like one. */
  readonly battery?: Value<BatteryState>;
  /** The computer is on the network by cable. */
  readonly cable?: boolean;
  readonly displays?: DisplaysPort;
  /** What icons show of this moment, beside those that always do. */
  readonly liveIcons?: Readonly<Record<string, LivePart>>;
}

const SOUND: SoundState = {
  available: true,
  volume: 55,
  muted: false,
  outputs: [
    { id: 'speakers', name: 'Speakers', selected: true },
    { id: 'phones', name: 'Headphones' },
  ],
  inputs: [
    { id: 'builtin-mic', name: 'Built-in Microphone', kind: 'builtin', selected: true },
    { id: 'usb-mic', name: 'Studio USB Microphone', kind: 'usb' },
    { id: 'virtual-mic', name: 'Virtual Audio Input', kind: 'virtual' },
  ],
};
const BATTERY: BatteryState = {
  available: true,
  level: 72,
  charging: false,
  plugged: false,
  lowPower: false,
  detail: '4 hours left',
  condition: 'Normal',
  health: 96,
  cycles: 42,
};
const SOURCES: readonly InputSource[] = [{ id: 'us', name: 'ABC', short: 'A', selected: true }];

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
  launch = () => false,
  onOpen = () => undefined,
  onNotifyAction,
  onNotifyReply,
  search,
  focus,
  continuity,
  trash,
  dialogs,
  systemDialogs = createSystemDialogs(),
  widgets,
  privacy,
  mediaPrivacy,
  audioFx,
  cameraFx,
  shortcutsStore,
  captureBackend,
  captureStore,
  controlsStore,
  battery: given,
  cable,
  displays,
  liveIcons,
}: MockOptions): MockSystem {
  const compositor = createFakeCompositor({ width: 1440, height: 900 });
  const mockContinuity = createMockContinuityStack();
  const own = new Map<string, () => void>();
  const ownReplies = new Map<string, (text: string) => void>();
  const sound = createValue(SOUND);
  const battery = given ?? createValue(BATTERY);
  const display = createValue<DisplayState>({ brightness: 100 });
  const lamp = pageDisplay();
  const input = createValue(SOURCES);
  const notes = createValue<readonly ShellNotification[]>([]);
  const apps = createValue<AppsState>({ installed: ALL, running: [HOME] });
  /** The programs from elsewhere that the person has let in. */
  const trusted = new Set<string>();
  let answered: (yes: boolean) => void = () => undefined;
  const ask = (question: AppQuestion, done: () => void): void => {
    // One at a time: a question that waits is answered with no.
    answered(false);
    answered = (yes) => {
      answered = () => undefined;
      apps.set(({ question: _question, ...state }) => state);
      if (yes) done();
    };
    apps.set((state) => ({ ...state, question }));
  };
  const icons = new LayeredIcons({ ...APP_ART, ...EXTRA_ART }, { ...LIVE, ...liveIcons });
  let next = 0;

  const open = (id: string): void => {
    if (launch(id)) return;
    const app = ALL.find((other) => other.id === id);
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
  const dismiss = (id: string): void => {
    own.delete(id);
    ownReplies.delete(id);
    notes.set((state) => state.filter((note) => note.id !== id));
  };

  const local: DesktopPorts['sound'] = {
    ...sound,
    setVolume: (volume) => sound.set((state) => ({ ...state, volume })),
    mute: (muted) => sound.set((state) => ({ ...state, muted })),
    select: (id) => sound.set((state) => ({ ...state, outputs: pick(state.outputs, id) })),
    selectInput: (id) => sound.set((state) => ({ ...state, inputs: pick(state.inputs ?? [], id) })),
  };
  let bridge: string | null | undefined;
  try {
    bridge = globalThis.localStorage?.getItem('yuzu.cast.bridge');
  } catch {
    bridge = null;
  }
  const cast = new CastSessions(
    bridge ? new CompanionBridge(bridge) : new WebDemoCastAdapter(),
    local,
    displays?.virtual,
  );
  const system: MockSystem = {
    compositor,
    notify: (note) => {
      next += 1;
      const id = `note-${next}`;
      const appName = ALL.find((app) => app.id === note.appId)?.name ?? note.appId;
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
          return ALL.find((other) => other.id === app)?.ownTitle ?? 0;
        },
      },
      apps: {
        ...apps,
        ownerOf: ({ appId }) => appId ?? 'unknown',
        icon: (id, look) => icons.get(id, look),
        open: (id, what) => {
          const runs = compositor.state().windows.some(({ appId }) => appId === id);
          if (!runs) system.ports.apps.launch(id);
          onOpen(id, what);
        },
        answer: (yes) => answered(yes),
        remove: (id) => {
          const app = EXTRAS.find((one) => one.id === id);
          if (!app) return;
          ask(
            {
              title: `Remove “${app.name}”?`,
              text: 'The program goes to the trash. What you made with it stays.',
              action: 'Remove',
            },
            () => {
              system.ports.apps.quit(id);
              apps.set((state) => ({
                ...state,
                installed: state.installed.filter((one) => one.id !== id),
              }));
            },
          );
        },
        launch: (id) => {
          const app = EXTRAS.find((one) => one.id === id);
          if (app && !trusted.has(id)) {
            ask(
              {
                title: `Open “${app.name}”?`,
                text: 'It does not come from the system, and it can do all that you can do. Open it only when you know where it is from.',
                action: 'Open',
              },
              () => {
                trusted.add(id);
                system.ports.apps.launch(id);
              },
            );
            return;
          }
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
      wifi: createMockWifi(cable),
      bluetooth: createMockBluetooth(),
      nearby: createMockNearby(),
      sound: local,
      cast,
      studio: new MultiVendorGroupEngine(cast, local, (ps) =>
        cast.setGroups(ps.map(({ id, name }) => ({ id, name }))),
      ),
      battery: {
        ...battery,
        history: noteBattery(battery),
        setLowPower: (lowPower) =>
          battery.set((state) => (state.lowPower === undefined ? state : { ...state, lowPower })),
      },
      ...(displays ? { displays } : {}),
      display: {
        ...display,
        setBrightness: (brightness) => {
          display.set(() => ({ brightness }));
          lamp.setBrightness(brightness);
        },
        setColors: lamp.setColors,
      },
      input: {
        ...input,
        configure: (ids) =>
          input.set((state) => {
            const active = ids.find((id) => state.some((s) => s.id === id && s.selected)) ?? ids[0];
            return ids.map((id) => ({ id, name: id, short: LAYOUTS[id], selected: id === active }));
          }),
        select: (id) =>
          input.set((state) => (state.some((s) => s.id === id) ? pick(state, id) : state)),
      },
      notifications: {
        ...notes,
        open: (id) => {
          const note = notes.state().find((other) => other.id === id);
          const press = own.get(id);
          dismiss(id);
          if (press) press();
          else if (note) system.ports.apps.launch(note.appId);
        },
        post: ({ open, appId, title, body, sender, quickReply, onReply }) => {
          const id = system.notify({
            appId,
            title,
            body,
            ...(sender ? { sender } : {}),
            ...(quickReply ? { quickReply } : {}),
          });
          own.set(id, open);
          if (onReply) ownReplies.set(id, onReply);
        },
        dismiss,
        act: (id, action) => {
          const note = notes.state().find((other) => other.id === id);
          if (note) onNotifyAction?.(note, action);
          dismiss(id);
        },
        reply: (id, text) => {
          const note = notes.state().find((other) => other.id === id);
          const handler = ownReplies.get(id);
          if (handler) handler(text);
          else if (note) onNotifyReply?.(note, text);
          dismiss(id);
        },
      },
      focus: focus ?? mockContinuity.focus,
      continuity: continuity ?? mockContinuity.continuity,
      softwareUpdates: testbenchSoftwareUpdates(),
      session: {
        can: ['sleep', 'restart', 'shut-down', 'lock', 'log-out', 'restart-shell'],
        end: onEnd,
      },
      store,
      ...(trash ? { trash } : {}),
      ...(dialogs ? { dialogs } : {}),
      systemDialogs,
      ...(search ? { search } : {}),
      ...(widgets ? { widgets } : {}),
      ...(privacy ? { privacy } : {}),
      ...(mediaPrivacy ? { mediaPrivacy } : {}),
      ...(audioFx ? { audioFx } : {}),
      ...(cameraFx ? { cameraFx } : {}),
      ...(shortcutsStore ? { shortcutsStore } : {}),
      ...(captureBackend ? { captureBackend } : {}),
      ...(captureStore ? { captureStore } : {}),
      ...(controlsStore ? { controlsStore } : {}),
    },
  };
  return system;
}
