/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn, type ChildProcess } from 'node:child_process';
import { createValue, type AppsPort, type AppsState } from '@kgx/desktop';
import type { AppIcons } from '@kgx/icons/node';
import type { ClientWindowState, Compositor } from '@kgx/spaces';
import type { Hub, Link } from '@kgx/yuzu-host/node';
import { appInfoOf, commandOf, inTerminal, isForeign, type Program } from '@kgx/yuzu-registry';
import type { Env, Registry } from '@kgx/yuzu-registry/node';
import { DIALOG_APP_ID_SUFFIX } from '../host/dialogs.js';
import { PROGRAMS, SOCKET, TOKEN, WAIT } from '../host/names.js';
import { FILES, TERMINAL } from '../programs/names.js';
import { barMenus } from './menus.js';
import { Pictures } from './pictures.js';
import { Questions } from './questions.js';
import type { IconThemes } from './theme.js';
import type { AppMenuService } from '../services/appmenu/index.js';
import { Turns, turnOf } from './turns.js';
import { cache, VARIANTS } from './variants.js';
import { buildBwrapCommand, type SandboxPolicy } from './sandbox.js';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface AppsOptions {
  readonly registry: Pick<Registry, 'state' | 'subscribe' | 'at' | 'trusts' | 'trust' | 'remove'>;
  /** How the programs in bundles reach the shell. They do not start without it. */
  readonly bundled?: {
    readonly link: Pick<Link, 'path' | 'token' | 'open' | 'quit' | 'onChange'>;
    readonly hub: Pick<Hub, 'look' | 'onLook' | 'select' | 'setApps'>;
  };
  /** Global D-Bus / Wayland / X11 application menus for foreign Linux windows. */
  readonly appMenu?: Pick<AppMenuService, 'menus' | 'subscribe'>;
  /** Optional TCC policy used to sandbox `.app` bundles via `bubblewrap` (`bwrap`). */
  readonly sandboxPolicy?: SandboxPolicy;
  readonly compositor: Pick<Compositor, 'state' | 'subscribe' | 'close'>;
  readonly icons: Pick<AppIcons, 'icon'>;
  readonly themes: Pick<IconThemes, 'find'>;
  readonly env: Env;
  readonly report: (message: string) => void;
  /** Where the commands of this shell's own programs are. */
  readonly commands?: string;
  /** Where the bundles of the system are. */
  readonly programs?: string;
}

export interface Apps extends AppsPort {
  /**
   * Starts a program with files, or gives them to it when it runs once for all. In the place of
   * its name there may be the path of a bundle or an image that is not installed.
   */
  readonly open: (id: string, files: readonly string[]) => void;
  /** Starts the program of the desktop, without a window, and again whenever it ends. */
  readonly keepDesktop: () => void;
  /** Starts a program that has something to do without a window. */
  readonly wait: (id: string) => void;
  readonly stop: () => void;
}

const withCommands = (env: Env, commands: string | undefined): Env =>
  commands === undefined ? env : { ...env, PATH: [commands, env.PATH].filter(Boolean).join(':') };

/** What a program needs to know to come to this compositor and not to another. */
export function programEnv(env: Env, socket: string, display?: number): Record<string, string> {
  const own = Object.entries(env).flatMap(([key, value]) =>
    value === undefined ? [] : [[key, value]],
  );
  const all: Record<string, string> = Object.fromEntries(own);
  delete all.DISPLAY;
  // Child apps are Wayland/X11 clients of this shell, never nested DRM sessions.
  delete all.KGX_SESSION;
  return {
    ...all,
    WAYLAND_DISPLAY: socket,
    ...(display === undefined ? {} : { DISPLAY: `:${display}` }),
    XDG_SESSION_TYPE: 'wayland',
    XDG_CURRENT_DESKTOP: 'YuzuOS',
    GDK_BACKEND: 'wayland,x11',
    QT_QPA_PLATFORM: 'wayland;xcb',
    // They ask the desktop for a file instead of drawing a dialog of their own.
    GTK_USE_PORTAL: '1',
    GDK_DEBUG: 'portals',
    QT_QPA_PLATFORMTHEME: 'xdgdesktopportal',
    MOZ_ENABLE_WAYLAND: '1',
    ELECTRON_OZONE_PLATFORM_HINT: 'auto',
  };
}

/**
 * A launcher may choose another theme of Qt by `env`, and with that the dialogs of another desktop.
 */
export function withOurDialogs(words: readonly string[]): readonly string[] {
  if (!/^(?:.*\/)?env$/.test(words[0] ?? '')) return words;
  const theme = words.findIndex((word) => word.startsWith('QT_QPA_PLATFORMTHEME='));
  const command = words.findIndex((word, at) => at > 0 && !/^-|^\w+=/.test(word));
  return theme > 0 && theme < command ? words.toSpliced(theme, 1) : words;
}

/** A program that ends sooner than this after its start will not do better the next time. */
const SOON_MS = 5000;

const lower = (text: string | undefined): string => (text ?? '').toLowerCase();
/** The last word of `org.example.Editor`. */
const lastWord = (id: string): string => lower(id.split('.').at(-1));

/** The program a window belongs to: by its name, its window class, then the last word of either. */
export function ownerOf(entries: readonly Program[], window: ClientWindowState): string {
  const raw = window.appId ?? '';
  const name = raw.endsWith(DIALOG_APP_ID_SUFFIX)
    ? raw.slice(0, -DIALOG_APP_ID_SUFFIX.length)
    : raw;
  const by = (matches: (entry: Program) => boolean): string | undefined =>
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
  const {
    registry,
    bundled,
    appMenu,
    sandboxPolicy,
    compositor,
    icons,
    themes,
    env,
    report,
    commands,
    programs,
  } = options;
  const hasBwrap =
    process.platform === 'linux' && (existsSync('/usr/bin/bwrap') || existsSync('/bin/bwrap'));
  /** Those that were started from where they lie. */
  const loose = new Map<string, Program>();
  const installed = (): readonly Program[] => registry.state().programs;
  const find = (id: string): Program | undefined =>
    installed().find((program) => program.id === id) ?? loose.get(id);
  const turns = new Turns({ env, report });
  let keeping = false;
  let awake = false;
  const children = new Map<string, Set<ChildProcess>>();
  /** What was asked of a program that runs once for all and has only begun to start. */
  const asked = new Map<string, (readonly string[])[]>();
  const listed = (): AppsState['installed'] =>
    installed().map(({ id, name, keywords, categories, removable }) => ({
      id,
      name,
      keywords,
      categories,
      removable,
    }));
  const state = createValue<AppsState>({ installed: listed(), running: [] });
  const questions = new Questions(() =>
    state.set(({ installed: all, running }) => {
      const question = questions.now();
      return { installed: all, running, ...(question ? { question } : {}) };
    }),
  );
  const tell = (title: string, error: unknown): void => {
    const text = error instanceof Error ? error.message : String(error);
    report(`${title} ${text}`);
    void questions.ask({ title, text });
  };
  const variants = cache();
  const pictures = new Pictures({
    icons,
    themes,
    onChange: () => state.set((before) => ({ ...before, installed: [...before.installed] })),
    report,
  });
  const owner = (window: ClientWindowState): string =>
    ownerOf([...installed(), ...loose.values()], window);

  const count = (): void => {
    const windows = Map.groupBy(compositor.state().windows, owner);
    for (const [id, all] of children)
      for (const { pid } of all) turns.give(pid, turnOf(windows.get(id) ?? []));
    const open = windows.keys();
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
    start(FILES, [], true);
  };
  const unsubscribe = compositor.subscribe(() => {
    count();
    wake();
  });

  const follow = (): void => {
    bundled?.hub.setApps(installed().map(appInfoOf));
    state.set((before) => ({ ...before, installed: listed() }));
  };
  const unfollow = registry.subscribe(follow);
  follow();
  const unlink = bundled?.link.onChange(() => {
    for (const [id, all] of asked) {
      while (all[0] && bundled.link.open(id, all[0])) all.shift();
      if (all.length === 0) asked.delete(id);
    }
  });
  const unlook = bundled?.hub.onLook(() => state.set((before) => ({ ...before })));
  const unmenu = appMenu?.subscribe(() => state.set((before) => ({ ...before })));

  function start(id: string, files: readonly string[] = [], waits = false): void {
    const entry = find(id);
    const { socket, display } = compositor.state();
    if (!entry || socket === undefined) return;
    if (entry.manifest && !bundled) {
      report(`${entry.name} does not start: the shell has no socket for programs.`);
      return;
    }
    const words = withOurDialogs(commandOf(entry, waits ? [WAIT, ...files] : files));
    const foreign = entry.terminal ? inTerminal(env, words) : words;
    if (foreign === null) {
      open(TERMINAL, [entry.folder ?? env.HOME ?? '/', '--', ...words]);
      return;
    }
    const from = Date.now();
    // Zero-trust: sandbox EVERY `.app` bundle (both system apps AND third-party apps) via bwrap,
    // sparing only background desktop-host waits and Settings itself so the user can always grant permissions.
    const roBinds: string[] = [];
    if (commands) {
      const appRoot = dirname(commands);
      roBinds.push(appRoot);
      // When running from a monorepo checkout under $HOME, `yuzu-host` resolves `@kgx/*`
      // workspace symlinks from the workspace root; mount only code/deps read-only.
      let probe = appRoot;
      for (let depth = 0; depth < 4; depth += 1) {
        if (existsSync(join(probe, 'pnpm-workspace.yaml'))) {
          for (const part of ['node_modules', 'packages', 'crates', 'package.json']) {
            const target = join(probe, part);
            if (existsSync(target)) roBinds.push(target);
          }
          break;
        }
        const parent = dirname(probe);
        if (parent === probe) break;
        probe = parent;
      }
    }
    if (env.HOME) {
      roBinds.push(join(env.HOME, '.local', 'share', 'fonts'));
      roBinds.push(join(env.HOME, '.config', 'fontconfig'));
    }
    // Sandbox third-party `.app` bundles (`origin !== 'system'`); first-party OS utilities
    // (Files, Terminal, Activity Monitor, Console, Disk Utility, Settings, etc.) need host access.
    const effectiveCommand =
      sandboxPolicy && entry.manifest && entry.origin !== 'system' && hasBwrap && !waits
        ? buildBwrapCommand({
            appId: id,
            command: foreign,
            ...(env.HOME ? { home: env.HOME } : {}),
            ...(env.XDG_RUNTIME_DIR ? { runtimeDir: env.XDG_RUNTIME_DIR } : {}),
            ...(entry.folder ? { bundleDir: entry.folder } : {}),
            roBinds,
            policy: sandboxPolicy,
          })
        : foreign;
    const [program, ...rest] = turns.command(id, effectiveCommand);
    if (program === undefined) return;
    const child = spawn(program, rest, {
      cwd: entry.folder ?? env.HOME,
      env: {
        ...programEnv(withCommands(env, commands), socket, display),
        ...(bundled && entry.manifest
          ? {
              [SOCKET]: bundled.link.path,
              [TOKEN]: bundled.link.token(id),
              ...(programs === undefined ? {} : { [PROGRAMS]: programs }),
              ...(variants === undefined ? {} : { [VARIANTS]: fileURLToPath(variants) }),
            }
          : {}),
      },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    child.stderr?.setEncoding('utf8');
    let stderrBuf = '';
    let stderrLines = 0;
    child.stderr?.on('data', (chunk: string) => {
      if (stderrLines >= 40) return;
      stderrBuf += chunk;
      const lines = stderrBuf.split('\n');
      stderrBuf = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim() === '' || stderrLines >= 40) continue;
        stderrLines += 1;
        report(`[${entry.name}] ${line.slice(0, 400)}`);
      }
    });
    child.stderr?.on('end', () => {
      if (stderrBuf.trim() !== '' && stderrLines < 40) {
        report(`[${entry.name}] ${stderrBuf.trim().slice(0, 400)}`);
      }
    });
    const mine = children.get(id) ?? new Set();
    children.set(id, mine.add(child));
    const gone = (): void => {
      mine.delete(child);
      turns.forget(child.pid);
      if (mine.size === 0) {
        children.delete(id);
        asked.delete(id);
      }
      count();
      if (!keeping || id !== FILES || mine.size > 0) return;
      if (Date.now() - from >= SOON_MS) start(id, [], true);
      else report(`${entry.name} ends as soon as it starts, so it is not started again.`);
    };
    child.once('error', (error) => {
      tell(`“${entry.name}” does not start.`, error);
      gone();
    });
    child.once('exit', gone);
    count();
  }

  /** Whether it may start. A program from elsewhere is asked about once. */
  const allowed = async (program: Program): Promise<boolean> => {
    if (await registry.trusts(program)) return true;
    const yes = await questions.ask({
      title: `Open “${program.name}”?`,
      text: 'It does not come from the system, and it can do all that you can do. Open it only when you know where it is from.',
      action: 'Open',
    });
    if (yes) await registry.trust(program);
    return yes;
  };
  const openPath = async (path: string, files: readonly string[]): Promise<void> => {
    const program = await registry.at(path);
    const { id } = program;
    const known = installed().find((one) => one.id === id);
    // What is installed under this name is not to be taken for it.
    if (known && known.path !== program.path)
      throw new Error(`Another program with the name ${id} is installed.`);
    if (!known) loose.set(id, program);
    open(id, files);
  };
  const open = (id: string, files: readonly string[]): void => {
    if (id.startsWith('/')) {
      openPath(id, files).catch((error: unknown) => tell('The program does not start.', error));
      return;
    }
    const program = find(id);
    if (!program) return;
    if (program.manifest?.single === true) {
      if (bundled?.link.open(id, files) === true) return;
      if (children.has(id)) {
        asked.set(id, [...(asked.get(id) ?? []), files]);
        return;
      }
    }
    if (isForeign(program)) {
      allowed(program).then(
        (yes) => (yes ? start(id, files) : undefined),
        (error: unknown) => tell(`“${program.name}” does not start.`, error),
      );
      return;
    }
    start(id, files);
  };

  const quit = (id: string): void => {
    if (id === FILES) return;
    const mine = compositor.state().windows.filter((window) => owner(window) === id);
    for (const window of mine) compositor.close(window.id);
    if (mine.length > 0 || bundled?.link.quit(id) === true) return;
    for (const child of children.get(id) ?? []) child.kill('SIGTERM');
  };
  const forceQuit = (id: string): void => {
    const mine = compositor.state().windows.filter((window) => owner(window) === id);
    for (const window of mine) compositor.close(window.id);
    bundled?.link.quit(id);
    for (const child of children.get(id) ?? []) child.kill('SIGKILL');
    if (id === FILES) {
      wake();
    }
  };
  const remove = (id: string): void => {
    const program = find(id);
    if (!program) return;
    const { name, origin } = program;
    const thrown = origin === 'bundle' || origin === 'image' || origin === 'entry';
    questions
      .ask({
        title: `Remove “${name}”?`,
        text: thrown
          ? 'The program goes to the trash. What you made with it stays.'
          : 'The program is removed from this computer. What you made with it stays.',
        action: 'Remove',
      })
      .then(async (yes) => {
        if (!yes) return;
        quit(id);
        await registry.remove(id);
      })
      .catch((error: unknown) => tell(`“${name}” is not removed.`, error));
  };

  return {
    state: state.state,
    subscribe: state.subscribe,
    ownerOf: owner,
    ...(find(FILES) !== undefined ? { desktopApp: FILES } : {}),
    keepDesktop: () => {
      keeping = find(FILES) !== undefined;
      count();
      wake();
    },
    wait: (id) => {
      if (!children.has(id)) start(id, [], true);
    },
    launch: (id) => open(id, []),
    open,
    ...(bundled || appMenu
      ? {
          menus: (id: string, windowId?: number) => {
            const own = bundled
              ? barMenus(bundled.hub.look(id).menus, (item) => bundled.hub.select(id, item))
              : [];
            if (own.length > 0) return own;
            return windowId !== undefined && appMenu ? appMenu.menus(windowId) : own;
          },
        }
      : {}),
    ...(bundled
      ? {
          badge: (id: string) => bundled.hub.look(id).badge ?? undefined,
          progress: (id: string) => bundled.hub.look(id).progress ?? undefined,
        }
      : {}),
    answer: (yes) => questions.answer(yes),
    remove,
    // A program with windows is asked to close them: it may have something to save.
    quit,
    forceQuit,
    icon: (id, look) => pictures.get(id, find(id)?.icon, look),
    stop: () => {
      keeping = false;
      unsubscribe();
      unlook?.();
      unmenu?.();
      unlink?.();
      unfollow();
      for (const child of children.get(FILES) ?? []) child.kill('SIGTERM');
    },
  };
}
