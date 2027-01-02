/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FrameDrag, FrameResize } from '@kgx/shell';
import {
  activateApp,
  createDesktop,
  dragWindow,
  dropWindow,
  endApp,
  focusWindow,
  loadDesktop,
  resizeWindow,
  runCommand,
  saveDesktop,
  setScreens,
  startApp,
  type DesktopState,
  type Drag,
  type Rect,
  type Screen,
} from '@kgx/spaces';
import { WindowBridge } from './bridge.js';
import {
  calmState,
  initialShellState,
  nextBanners,
  readSavedShell,
  WindowSubscribers,
} from './calm.js';
import { firstApps, startSystem } from '../system/start.js';
import { ShellEnvironmentClock } from './clock.js';
import { changedKeys, makeNew, runHardwareKey, shownKeys, type KeyMap } from './keys.js';
import type { DesktopPorts, SessionEnd } from './ports.js';
import { listenKeys, stepApp } from './switcher.js';
import { attachGlobalShortcutManager, ShortcutManager } from '../shortcuts/manager.js';
import { CaptureController } from '../capture/controller.js';
import { ControlCenterStore } from '../controls/store.js';
import { DropTiles } from './tiles.js';
import { readWishes, WISHES, type Wishes } from './wishes.js';

export type View = 'desk' | 'overview' | 'app-windows' | 'launchpad';

export interface ShellState {
  readonly desktop: DesktopState;
  readonly wishes: Wishes;
  readonly view: View;
  readonly search: boolean;
  /** System-wide Emoji & Symbols picker popover visibility. */
  readonly emojiPicker: boolean;
  /** Active Edit Widgets gallery drawer target (`desktop` or `notificationCenter`), or null. */
  readonly widgetGallery: 'desktop' | 'notificationCenter' | null;
  /** The menu or panel of the bar that is open, and the screen it is on. */
  readonly bar: { readonly screen: string; readonly id: string; readonly alt?: boolean } | null;
  /** The program chosen in the switcher, while the person holds the key. */
  readonly switching: string | null;
  /** The window in the hand, and what it will fill. */
  readonly held: { readonly window: number; readonly preview: Rect | null } | null;
  readonly level: 'volume' | 'brightness' | 'keyboard-brightness' | null;
  /** The screen that the person called the dock to. */
  readonly dockScreen: string | null;
  /** Programs that have been started and have no window yet. */
  readonly starting: readonly string[];
  /** What the shell asks about before it does it. */
  readonly asking: SessionEnd | 'about' | 'force-quit' | 'clipboard' | null;
  /** The notifications in the corner; the others are in the Notification Center. */
  readonly banners: readonly string[];
}

const LEVEL_MS = 1400;
const START_MS = 8000;
const SAVE_MS = 400;
const EDGE_MS = 900;

export class DesktopShell {
  readonly tiles = new DropTiles();
  readonly shortcuts: ShortcutManager;
  readonly capture: CaptureController;
  readonly controls: ControlCenterStore;
  private current: ShellState;
  private resting: ShellState;
  private keys: KeyMap;
  private readonly bridge: WindowBridge;
  private readonly envClock: ShellEnvironmentClock;
  private readonly listeners = new Set<() => void>();
  private readonly calmListeners = new Set<() => void>();
  private readonly windowSubs = new WindowSubscribers();
  private readonly leave: (() => void)[] = [];
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private leaveKeys: (() => void) | undefined;
  private gesture: { base: DesktopState; made: DesktopState; drag: Drag | null } | null = null;
  private seen: ReadonlySet<string>;
  private restored = false;

  constructor(
    readonly ports: DesktopPorts,
    screens: readonly Screen[],
    wishes: Partial<Wishes> = {},
  ) {
    const saved = ports.store.load();
    const read = readSavedShell(saved);
    const all = readWishes(read?.wishes, { ...WISHES, ...wishes });
    ports.input.configure?.(all.menu.sources);
    this.shortcuts = new ShortcutManager(
      ports.shortcutsStore ? { store: ports.shortcutsStore } : {},
    );
    this.shortcuts.setBase(changedKeys(all));
    this.keys = shownKeys(all, this.shortcuts);
    this.capture = new CaptureController({
      ...(ports.captureBackend ? { backend: ports.captureBackend } : {}),
      ...(ports.captureStore ? { store: ports.captureStore } : {}),
    });
    this.controls = new ControlCenterStore(ports.controlsStore);
    this.bridge = new WindowBridge(ports.windows, ports.apps);
    this.seen = new Set(ports.notifications.state().map(({ id }) => id));
    this.current = initialShellState(
      read ? loadDesktop(read.desktop, screens) : createDesktop(screens),
      all,
    );
    this.resting = this.current;
    this.envClock = new ShellEnvironmentClock(
      () => this.current.wishes,
      (patch) => this.wish(patch),
    );
    this.envClock.sync();
  }

  /** Begins to listen to the system, and starts the programs of the last session. */
  start(): () => void {
    const { windows, apps, notifications, focus } = this.ports;
    const followFocus = () => {
      const active = focus?.state().active ?? false;
      if (this.current.wishes.quiet !== active) this.wish({ quiet: active });
    };
    this.leave.push(
      windows.subscribe(() => this.pull()),
      apps.subscribe(() => this.follow()),
      notifications.subscribe(() => this.notify()),
      ...(focus ? [focus.subscribe(followFocus)] : []),
      this.envClock.start(),
      attachGlobalShortcutManager(this.shortcuts),
      this.capture.bindShortcuts(this.shortcuts),
      startSystem(this),
      this.shortcuts.subscribe(() => {
        this.keys = shownKeys(this.current.wishes, this.shortcuts);
        this.listen();
      }),
    );
    this.listen();
    this.follow();
    this.pull();
    if (!this.restored) {
      this.restored = true;
      for (const app of firstApps(this)) this.launch(app);
    }
    return () => {
      if (this.timers.has('save')) this.save();
      for (const timer of this.timers.values()) clearTimeout(timer);
      this.timers.clear();
      for (const leave of this.leave.splice(0)) leave();
      this.capture.dispose();
      this.controls.dispose();
      this.leaveKeys?.();
      this.leaveKeys = undefined;
    };
  }

  readonly state = (): ShellState => this.current;
  readonly calm = (): ShellState => this.resting;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly subscribeCalm = (listener: () => void): (() => void) => {
    this.calmListeners.add(listener);
    return () => this.calmListeners.delete(listener);
  };
  readonly subscribeWindow = (id: number, listener: () => void): (() => void) =>
    this.windowSubs.subscribe(id, listener);

  get keyMap(): KeyMap {
    return this.keys;
  }

  set(change: Partial<ShellState>): void {
    const before = this.current;
    this.current = { ...before, ...change };
    const resting = this.resting;
    this.resting = calmState(resting, this.current);
    const { desktop, wishes } = this.current;
    if (desktop !== before.desktop) this.bridge.push(before.desktop, desktop);
    if (wishes.keys !== before.wishes.keys || wishes.keyboard !== before.wishes.keyboard) {
      this.shortcuts.setBase(changedKeys(wishes));
      this.keys = shownKeys(wishes, this.shortcuts);
      this.listen();
    } else if ((before.switching === null) !== (this.current.switching === null)) this.listen();
    if (wishes.menu.sources !== before.wishes.menu.sources)
      this.ports.input.configure?.(wishes.menu.sources);
    if (wishes !== before.wishes) this.envClock.sync();
    if (desktop !== before.desktop || wishes !== before.wishes) {
      if (!this.timers.has('save')) this.after('save', SAVE_MS, () => this.save());
    }
    for (const listener of this.listeners) listener();
    this.windowSubs.notifyChanged(before.desktop.windows, desktop.windows);
    if (resting !== this.resting) for (const listener of this.calmListeners) listener();
  }

  /** Changes the windows and desktops with a function of `@kgx/spaces`. */
  act(change: (desktop: DesktopState) => DesktopState): void {
    const before = this.current.desktop;
    const desktop = this.owned(before, change(before));
    if (desktop !== before) this.set({ desktop });
  }

  /** On a desktop without a window to go to, the program that owns the desktop is in front. */
  private owned(before: DesktopState, after: DesktopState): DesktopState {
    const { desktopApp } = this.ports.apps;
    if (after.current === before.current || after.focused !== null) return after;
    if (desktopApp === undefined || !after.apps.includes(desktopApp)) return after;
    return startApp(after, desktopApp);
  }

  wish(change: Partial<Wishes>): void {
    this.set({ wishes: { ...this.current.wishes, ...change } });
  }

  screens(screens: readonly Screen[]): void {
    this.act((desktop) => setScreens(desktop, screens));
  }

  /** Runs a command by its name: one of `KEYS`, or one of `runCommand` of `@kgx/spaces`. */
  command(name: string): void {
    const { desktop, view, search } = this.current;
    const [front] = desktop.apps;
    if (name === 'lock') return this.leaveSession('lock');
    switch (name) {
      case 'overview':
      case 'app-windows':
      case 'launchpad':
        this.set({
          view: view === name ? 'desk' : name,
          search: false,
          emojiPicker: false,
          bar: null,
        });
        return;
      case 'search':
        this.set({ search: !search, emojiPicker: false, bar: null });
        return;
      case 'emoji-picker':
        this.set({ emojiPicker: !this.current.emojiPicker, search: false, bar: null });
        return;
      case 'new-window':
      case 'another-window':
        return makeNew(this, front, name === 'new-window');
      case 'switch-app':
      case 'switch-app-back':
        return stepApp(this, name === 'switch-app' ? 1 : -1);
      case 'close':
        if (desktop.focused !== null) this.ports.windows.close(desktop.focused);
        return;
      case 'quit':
        if (front !== undefined && front !== this.ports.apps.desktopApp)
          this.ports.apps.quit(front);
        return;
      default:
        if (runHardwareKey(this, name)) return;
        this.act((state) => runCommand(state, name));
    }
  }

  /** The person let go of the keys: the switcher goes to what is chosen. */
  release(app = this.current.switching): void {
    const switching = app;
    if (switching === null || this.current.switching === null) return;
    const beforeFocused = this.current.desktop.focused;
    this.set({ switching: null, view: 'desk' });
    if (this.current.desktop.apps.includes(switching)) this.open(switching);
    const afterFocused = this.current.desktop.focused;
    if (afterFocused !== null && afterFocused === beforeFocused) this.ports.windows.focus(afterFocused);
  }

  /** A press on the bare desktop: the windows go aside, and its own program comes to the front. */
  pressDesktop(): void {
    if (this.current.view !== 'desk') return;
    const { desktopApp } = this.ports.apps;
    this.act((state) => {
      const next = runCommand(state, 'show-desktop');
      if (!next.bare || desktopApp === undefined || !next.apps.includes(desktopApp)) return next;
      return startApp(next, desktopApp);
    });
  }

  /** Starts a program, or goes to it when it runs. */
  open(app: string): void {
    this.set({ view: 'desk', search: false, bar: null });
    if (!this.ports.apps.state().running.includes(app)) {
      this.launch(app);
      return;
    }
    // Its first window is on the way.
    if (this.current.starting.includes(app)) return;
    const { windows, focused } = this.current.desktop;
    if (Object.values(windows).some((window) => window.app === app)) {
      this.act((desktop) => activateApp(desktop, app, { restore: true }));
    }
    // A program that runs without a window opens one when it is asked for.
    else if (focused === null || windows[focused]?.app !== app) this.launch(app);
  }

  launch(app: string): void {
    const has = Object.values(this.current.desktop.windows).some((window) => window.app === app);
    if (!has) {
      this.set({ starting: [...new Set([...this.current.starting, app])] });
      this.after(`start:${app}`, START_MS, () => this.started(app));
    }
    this.ports.apps.launch(app);
  }

  /** Gives files or links to a program, which comes to the front with them. */
  openWith(app: string, what: readonly string[]): void {
    const { open } = this.ports.apps;
    const has = Object.values(this.current.desktop.windows).some((window) => window.app === app);
    // Without a window of it to show, the program is started with them.
    if (has || !open) this.open(app);
    else this.set({ view: 'desk', search: false, bar: null });
    open?.(app, what);
  }

  drag(id: number, drag: FrameDrag): void {
    const { phase, from, to, alt, free } = drag;
    if (phase === 'start') this.take();
    const gesture = this.gesture;
    if (!gesture) return;
    if (phase === 'cancel') {
      this.letGo(gesture.base);
      return;
    }
    const { base } = gesture;
    if (phase === 'end') {
      const last = gesture.drag ?? dragWindow(base, id, from, to, { anywhere: alt, plain: free });
      this.letGo(dropWindow(base, last, id, to));
      return;
    }
    const next = dragWindow(base, id, from, to, { anywhere: alt, plain: free });
    this.gesture = { base, made: next.state, drag: next };
    this.set({ desktop: next.state, held: { window: id, preview: next.preview } });
    this.restAtEdge(id, drag);
  }

  resize(id: number, { phase, edge, dx, dy, free }: FrameResize): void {
    if (phase === 'start') this.take();
    const gesture = this.gesture;
    if (!gesture) return;
    if (phase === 'end' || phase === 'cancel') {
      this.letGo(phase === 'end' ? gesture.made : gesture.base);
      return;
    }
    const made = resizeWindow(gesture.base, id, edge, dx, dy, { plain: free });
    this.gesture = { ...gesture, made };
    this.set({ desktop: made, held: { window: id, preview: null } });
  }

  /** Ends the session. What closes programs is asked about first. */
  leaveSession(how: SessionEnd, sure = false): void {
    if (!sure && how !== 'lock' && how !== 'sleep') {
      this.set({ asking: how, bar: null });
      return;
    }
    this.set({ asking: null, bar: null });
    this.save();
    this.ports.session.end(how);
  }

  setVolume(volume: number): void {
    const { sound } = this.ports;
    if (sound.state().muted && volume > 0) sound.mute(false);
    sound.setVolume(Math.max(0, Math.min(100, volume)));
  }

  /** A key of the keyboard: the change, and its display for a moment. */
  stepLevel(kind: 'volume' | 'brightness' | 'keyboard-brightness', by: number): void {
    const { sound, display } = this.ports;
    if (kind === 'volume') {
      if (by !== 0) this.setVolume(sound.state().volume + by);
    } else if (kind === 'keyboard-brightness') {
      const base =
        display.state().keyboardBrightness ?? this.controls.state().display.keyboardBrightness;
      const next = Math.max(0, Math.min(100, Math.round(base + by)));
      display.setKeyboardBrightness?.(next);
      this.controls.setDisplayEffect('keyboardBrightness', next);
    } else {
      display.setBrightness(Math.max(0, Math.min(100, (display.state().brightness ?? 100) + by)));
    }
    this.set({ level: kind });
    this.after('level', LEVEL_MS, () => this.set({ level: null }));
  }

  dropBanner(id: string): void {
    this.set({ banners: this.current.banners.filter((other) => other !== id) });
  }

  /** What programs have changed since the last look. */
  private pull(): void {
    // A drag counts from the state at its start, so what comes meanwhile waits for its end.
    if (this.gesture) return;
    const { desktop, starting } = this.current;
    const next = this.bridge.pull(desktop);
    if (next === desktop) return;
    this.set({ desktop: next });
    for (const app of starting) {
      if (Object.values(next.windows).some((window) => window.app === app)) this.started(app);
    }
  }

  private started(app: string): void {
    this.cancel(`start:${app}`);
    this.set({ starting: this.current.starting.filter((other) => other !== app) });
  }

  private follow(): void {
    if (this.gesture) return;
    const { running } = this.ports.apps.state();
    const before = this.current.desktop;
    this.act((desktop) => {
      let next = desktop;
      for (const app of running) if (!next.apps.includes(app)) next = startApp(next, app);
      for (const app of next.apps) if (!running.includes(app)) next = endApp(next, app);
      return next;
    });
    // The state of the port itself has changed without mutating the desktop; avoid double-notifying.
    if (this.current.desktop === before) {
      for (const listener of this.listeners) listener();
      for (const listener of this.calmListeners) listener();
    }
  }

  private notify(): void {
    const notes = this.ports.notifications.state();
    const { banners, wishes } = this.current;
    const next = nextBanners(notes, this.seen, banners, wishes.quiet, this.ports.focus);
    this.seen = new Set(notes.map(({ id }) => id));
    this.set({ banners: next });
  }

  private listen(): void {
    const prev = this.leaveKeys;
    this.leaveKeys = listenKeys(this);
    prev?.();
  }
  private take(): void {
    this.gesture = { base: this.current.desktop, made: this.current.desktop, drag: null };
  }
  private letGo(desktop: DesktopState): void {
    this.gesture = null;
    this.cancel('edge');
    this.set({ desktop, held: null });
    this.follow();
    this.pull();
  }

  /** A window that rests at the side of the screen goes on to the desktop beside. */
  private restAtEdge(id: number, { to, from }: FrameDrag): void {
    const frame = this.current.desktop.screens.find(
      ({ frame: f }) => to.y >= f.y && to.y < f.y + f.height,
    )?.frame;
    const side = !frame ? 0 : to.x <= frame.x + 1 ? -1 : to.x >= frame.x + frame.width - 2 ? 1 : 0;
    if (side === 0) return this.cancel('edge');
    if (this.timers.has('edge')) return;
    this.after('edge', EDGE_MS, () => {
      const gesture = this.gesture;
      if (!gesture) return;
      const command = side < 0 ? 'window-space-left' : 'window-space-right';
      const base = runCommand(focusWindow(gesture.base, id), command);
      if (base === gesture.base || base.windows[id]?.space === gesture.base.windows[id]?.space)
        return;
      const next = dragWindow(base, id, from, to, { plain: true });
      this.gesture = { base, made: next.state, drag: next };
      this.set({ desktop: next.state, held: { window: id, preview: null } });
    });
  }

  private cancel(name: string): void {
    clearTimeout(this.timers.get(name));
    this.timers.delete(name);
  }
  private after(name: string, ms: number, act: () => void): void {
    this.cancel(name);
    this.timers.set(name, setTimeout(() => { this.timers.delete(name); act(); }, ms));
  }

  /** Writes the arrangement now, for a session that ends. */
  save(): void {
    this.cancel('save');
    const { desktop, wishes } = this.current;
    this.ports.store.save(JSON.stringify({ desktop: saveDesktop(desktop), wishes }));
  }
}
