/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn, type ChildProcess } from 'node:child_process';
import { LayeredIcons } from '@kgx/desktop/programs';
import { createValue, type AppsPort, type AppsState, type IconLook } from '@kgx/desktop';
import type { AppIcons } from '@kgx/icons/node';
import type { ClientWindowState, Compositor } from '@kgx/spaces';
import type { Hub, Link } from '@kgx/yuzu-host/node';
import type { Bundle } from '@kgx/yuzu-registry/node';
import { SOCKET, TOKEN } from '../host/names.js';
import { FILES, programOf, WAIT } from '../programs/names.js';
import { entryOf } from './bundles.js';
import { commandOf, type DesktopEntry } from './entry.js';
import type { Env } from './folders.js';
import { barMenus } from './menus.js';
import type { IconThemes } from './theme.js';

export interface AppsOptions {
  readonly entries: readonly DesktopEntry[];
  /** The programs in bundles, and how they reach the shell. */
  readonly bundled?: {
    readonly bundles: readonly Bundle[];
    readonly link: Pick<Link, 'path' | 'token' | 'open' | 'quit'>;
    readonly hub: Pick<Hub, 'look' | 'onLook' | 'select'>;
  };
  readonly compositor: Pick<Compositor, 'state' | 'subscribe' | 'close'>;
  readonly icons: Pick<AppIcons, 'icon'>;
  readonly themes: Pick<IconThemes, 'find'>;
  readonly env: Env;
  readonly report: (message: string) => void;
  /** Where the commands of this shell's own programs are. */
  readonly commands?: string;
  /** Asks a program that runs for a window. False when it does not run or cannot be asked. */
  readonly activate?: (id: string) => Promise<boolean>;
}

export interface Apps extends AppsPort {
  /** Starts a program with files, or gives them to it when it runs once for all. */
  readonly open: (id: string, files: readonly string[]) => void;
  /** Starts the program of the desktop, without a window, and again whenever it ends. */
  readonly keepDesktop: () => void;
  readonly stop: () => void;
}

/** What the shell calls its Launchpad where it asks for an icon. */
const LAUNCHPAD = 'launchpad';

const withCommands = (env: Env, commands: string | undefined): Env =>
  commands === undefined ? env : { ...env, PATH: [commands, env.PATH].filter(Boolean).join(':') };

/** What a program needs to know to come to this compositor and not to another. */
export function programEnv(env: Env, socket: string, display?: number): Record<string, string> {
  const own = Object.entries(env).flatMap(([key, value]) =>
    value === undefined ? [] : [[key, value]],
  );
  const all: Record<string, string> = Object.fromEntries(own);
  delete all.DISPLAY;
  return {
    ...all,
    WAYLAND_DISPLAY: socket,
    ...(display === undefined ? {} : { DISPLAY: `:${display}` }),
    XDG_SESSION_TYPE: 'wayland',
    XDG_CURRENT_DESKTOP: 'YuzuOS',
    GDK_BACKEND: 'wayland,x11',
    QT_QPA_PLATFORM: 'wayland;xcb',
    MOZ_ENABLE_WAYLAND: '1',
    ELECTRON_OZONE_PLATFORM_HINT: 'auto',
  };
}

/** A program that ends sooner than this after its start will not do better the next time. */
const SOON_MS = 5000;

const lower = (text: string | undefined): string => (text ?? '').toLowerCase();
/** The last word of `org.example.Editor`. */
const lastWord = (id: string): string => lower(id.split('.').at(-1));

/** The program a window belongs to: by its name, its window class, then the last word of either. */
export function ownerOf(entries: readonly DesktopEntry[], window: ClientWindowState): string {
  const name = window.appId ?? '';
  const by = (matches: (entry: DesktopEntry) => boolean): string | undefined =>
    name === '' ? undefined : entries.find(matches)?.id;
  return (
    by(({ id }) => id === name) ??
    by(({ windowClass }) => lower(windowClass) === lower(name)) ??
    by(({ id }) => lower(id) === lower(name)) ??
    by(({ id }) => lastWord(id) === lastWord(name)) ??
    (name === '' ? `window-${window.id}` : name)
  );
}

export function createApps(options: AppsOptions): Apps {
  const { bundled, compositor, icons, themes, env, report, commands, activate } = options;
  const manifests = new Map(
    bundled?.bundles.map((bundle) => [bundle.manifest.id, bundle.manifest]),
  );
  // A bundle comes before a desktop entry of the same name.
  const entries = [
    ...(bundled?.bundles.map(entryOf) ?? []),
    ...options.entries.filter(({ id }) => !manifests.has(id)),
  ].toSorted((a, b) => a.name.localeCompare(b.name));
  const own = new LayeredIcons();
  let keeping = false;
  let awake = false;
  const children = new Map<string, Set<ChildProcess>>();
  const pictures = new Map<string, string | null>();
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const state = createValue<AppsState>({
    installed: entries.map(({ id, name, keywords }) => ({ id, name, keywords })),
    running: [],
  });
  const owner = (window: ClientWindowState): string => ownerOf(entries, window);

  const count = (): void => {
    const open = compositor.state().windows.map(owner);
    const always = keeping ? [FILES] : [];
    const running = [...new Set([...always, ...children.keys(), ...open])].toSorted();
    state.set((before) =>
      running.join('\n') === before.running.join('\n') ? before : { ...before, running },
    );
  };
  /** The compositor says where programs can come to only a while after it has begun. */
  const wake = (): void => {
    if (!keeping || awake || compositor.state().socket === undefined) return;
    awake = true;
    start(FILES, [WAIT]);
  };
  const unsubscribe = compositor.subscribe(() => {
    count();
    wake();
  });

  const unlook = bundled?.hub.onLook(() => state.set((before) => ({ ...before })));

  async function draw(key: string, icon: string, look: IconLook): Promise<void> {
    const source = await themes.find(icon);
    const style = { appearance: look.appearance, tint: look.tint };
    const made = source ? await icons.icon(source, { style, dark: look.dark }) : null;
    if (!made) return;
    pictures.set(key, `data:image/png;base64,${Buffer.from(made.png).toString('base64')}`);
    state.set((before) => ({ ...before }));
  }

  function start(id: string, more: readonly string[] = [], files: readonly string[] = []): void {
    const entry = byId.get(id);
    const { socket, display } = compositor.state();
    if (!entry || socket === undefined) return;
    const words = [...commandOf(entry, files), ...more];
    const from = Date.now();
    const [program, ...rest] = entry.terminal
      ? [env.TERMINAL ?? 'xdg-terminal-exec', ...words]
      : words;
    if (program === undefined) return;
    const child = spawn(program, rest, {
      cwd: entry.folder ?? env.HOME,
      env: {
        ...programEnv(withCommands(env, commands), socket, display),
        ...(bundled && manifests.has(id)
          ? { [SOCKET]: bundled.link.path, [TOKEN]: bundled.link.token(id) }
          : {}),
      },
      stdio: 'ignore',
    });
    const mine = children.get(id) ?? new Set();
    children.set(id, mine.add(child));
    const gone = (): void => {
      mine.delete(child);
      if (mine.size === 0) children.delete(id);
      count();
      if (!keeping || id !== FILES || mine.size > 0) return;
      if (Date.now() - from >= SOON_MS) start(id, [WAIT]);
      else report(`${entry.name} ends as soon as it starts, so it is not started again.`);
    };
    child.once('error', (error) => {
      report(`${entry.name} does not start: ${error.message}`);
      gone();
    });
    child.once('exit', gone);
    count();
  }

  const open = (id: string, files: readonly string[]): void => {
    if (manifests.get(id)?.single === true && bundled?.link.open(id, files) === true) return;
    if (id !== FILES || !activate) {
      start(id, [], files);
      return;
    }
    activate(id).then(
      (done) => (done ? undefined : start(id)),
      (error: unknown) => {
        report(`${id}: ${String(error)}`);
        start(id);
      },
    );
  };

  return {
    state: state.state,
    subscribe: state.subscribe,
    ownerOf: owner,
    ...(byId.has(FILES) ? { desktopApp: FILES } : {}),
    keepDesktop: () => {
      keeping = byId.has(FILES);
      count();
      wake();
    },
    launch: (id) => open(id, []),
    open,
    ...(bundled
      ? {
          menus: (id: string) =>
            barMenus(bundled.hub.look(id).menus, (item) => bundled.hub.select(id, item)),
          badge: (id: string) => bundled.hub.look(id).badge ?? undefined,
          progress: (id: string) => bundled.hub.look(id).progress ?? undefined,
        }
      : {}),
    // A program with windows is asked to close them: it may have something to save.
    quit: (id) => {
      if (id === FILES) return;
      const mine = compositor.state().windows.filter((window) => owner(window) === id);
      for (const window of mine) compositor.close(window.id);
      if (mine.length > 0 || bundled?.link.quit(id) === true) return;
      for (const child of children.get(id) ?? []) child.kill('SIGTERM');
    },
    icon: (id, look) => {
      // Our own programs come in layers, which show the time and the day as well.
      const program = programOf(id);
      const drawn = program === undefined ? undefined : own.get(program, look);
      if (drawn) return drawn;
      if (id === LAUNCHPAD) return own.get(id, look);
      const icon = byId.get(id)?.icon;
      if (icon === undefined) return undefined;
      const key = [id, look.appearance, look.tint, look.dark].join('/');
      if (!pictures.has(key)) {
        pictures.set(key, null);
        draw(key, icon, look).catch((error: unknown) =>
          report(`the icon of ${id}: ${String(error)}`),
        );
      }
      const src = pictures.get(key);
      if (!src) return undefined;
      // The engine leaves the plate of a clear icon open, so real glass lies below it as well.
      return look.appearance === 'clear' ? { src, glass: true } : src;
    },
    stop: () => {
      keeping = false;
      unsubscribe();
      unlook?.();
      for (const child of children.get(FILES) ?? []) child.kill('SIGTERM');
    },
  };
}
