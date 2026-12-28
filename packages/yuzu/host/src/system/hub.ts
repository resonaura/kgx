/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { parseAppMenu, type AppMenuEntry, type ApplicationMenuService } from '@kgx/app';
import {
  MissingServiceError,
  type AppInfo,
  type AssociationsService,
  type DockService,
  type IpcMessage,
  type IpcService,
  type Plain,
  type RegistryService,
  type SystemDialogRequest,
  type SystemDialogResponse,
  type SystemDialogService,
  type YuzuHost,
} from '../port/services.js';
import { SettingsBook, type TextStore } from './settings.js';
import { kindOf, takes } from './types.js';

/** What a program has told the shell about itself. */
export interface ProgramLook {
  readonly menus: readonly AppMenuEntry[];
  readonly badge: string | null;
  readonly progress: number | null;
}

const PLAIN: ProgramLook = { menus: [], badge: null, progress: null };
const HERE = { support: { supported: true } } as const;
const SHELL = 'shell';

/** The services that the shell has for its programs, wherever they run. */
export type ShellServices = Pick<
  YuzuHost,
  'settings' | 'applicationMenu' | 'dock' | 'ipc' | 'registry' | 'associations' | 'systemDialogs'
>;

export interface HubOptions {
  readonly texts: TextStore;
  readonly apps: readonly AppInfo[];
  /** Starts a program or brings it to the front. */
  readonly launch: (app: string, files: readonly string[]) => void;
  /** Asks the person whether a program goes. Left out where none can be removed. */
  readonly remove?: (app: string) => void;
  /** Presents a shell-owned floating vibrancy dialog for an app. */
  readonly presentDialog?: (
    app: string,
    request: SystemDialogRequest,
  ) => Promise<SystemDialogResponse>;
}

/**
 * Where the programs of one shell meet: their settings, menus, badges and messages. Those in the
 * same process get its services as they are, and the others over a socket.
 */
export class Hub {
  private apps: readonly AppInfo[];
  private readonly settings: SettingsBook;
  private readonly choices: ReturnType<SettingsBook['of']>;
  private readonly looks = new Map<string, ProgramLook>();
  private readonly seen = new Set<() => void>();
  private readonly changed = new Set<() => void>();
  private readonly selected = new Map<string, Set<(id: string) => void>>();
  private readonly topics = new Map<string, Set<(message: IpcMessage) => void>>();

  constructor(private readonly options: HubOptions) {
    this.apps = options.apps;
    this.settings = new SettingsBook(options.texts);
    this.choices = this.settings.of(`${SHELL}.opens`);
  }

  /** What the program of this name gets from the shell. */
  services(app: string): ShellServices {
    return {
      settings: this.settings.of(app),
      applicationMenu: this.menuOf(app),
      dock: this.dockOf(app),
      ipc: this.ipcOf(app),
      registry: this.registry,
      associations: this.associations,
      systemDialogs: this.dialogsOf(app),
    };
  }

  /** For the shell: what the program shows in the bar and in the dock. */
  look(app: string): ProgramLook {
    return this.looks.get(app) ?? PLAIN;
  }

  /** For the shell: calls `listener` when a look is another one. */
  onLook(listener: () => void): () => void {
    this.seen.add(listener);
    return () => void this.seen.delete(listener);
  }

  /** For the shell: the person chose something in the menus of the program. */
  select(app: string, item: string): void {
    for (const listener of this.selected.get(app) ?? []) listener(item);
  }

  /** For the shell: a program came or went. */
  setApps(apps: readonly AppInfo[]): void {
    this.apps = apps;
    for (const listener of this.changed) listener();
  }

  /** For the shell: the program is over, and nothing of it stays. */
  closed(app: string): void {
    this.selected.delete(app);
    for (const key of this.topics.keys()) {
      if (key.startsWith(`${app}/`)) this.topics.delete(key);
    }
    if (this.looks.delete(app)) this.show();
  }

  dispose(): void {
    this.settings.dispose();
    for (const kept of [this.seen, this.changed, this.selected, this.topics, this.looks]) {
      kept.clear();
    }
  }

  private show(): void {
    for (const listener of this.seen) listener();
  }

  private change(app: string, look: Partial<ProgramLook>): Promise<void> {
    this.looks.set(app, { ...this.look(app), ...look });
    this.show();
    return Promise.resolve();
  }

  private menuOf(app: string): ApplicationMenuService {
    return {
      ...HERE,
      set: async (menus) => this.change(app, { menus: parseAppMenu(menus) }),
      onSelect: (listener) => listen(this.selected, app, listener),
    };
  }

  private dockOf(app: string): DockService {
    return {
      ...HERE,
      setBadge: (badge) => this.change(app, { badge: badge === '' ? null : badge }),
      setProgress: (part) => {
        if (part !== null && !(part >= 0 && part <= 1))
          return Promise.reject(new RangeError('Progress goes from 0 to 1.'));
        return this.change(app, { progress: part });
      },
    };
  }

  private dialogsOf(app: string): SystemDialogService {
    const presenter = this.options.presentDialog;
    if (!presenter) {
      const reason = 'This shell does not present system dialogs.';
      return {
        support: { supported: false, reason },
        present: () => Promise.reject(new MissingServiceError('systemDialogs', reason)),
      };
    }
    return {
      ...HERE,
      present: (request) => presenter(app, request),
    };
  }

  private ipcOf(app: string): IpcService {
    return {
      ...HERE,
      send: (to, topic, data) => {
        const heard = this.topics.get(`${to}/${topic}`);
        if (!heard || heard.size === 0) return Promise.resolve(false);
        // As over a socket: the other one gets a copy, and gets it later.
        const message = { from: app, topic, data: structuredClone<Plain>(data) };
        queueMicrotask(() => {
          for (const listener of heard) listener(message);
        });
        return Promise.resolve(true);
      },
      on: (topic, listener) => listen(this.topics, `${app}/${topic}`, listener),
    };
  }

  private readonly registry: RegistryService = {
    ...HERE,
    list: () => Promise.resolve(this.apps),
    open: (id, files = []) => {
      if (!id.startsWith('/') && !this.apps.some((app) => app.id === id))
        return Promise.reject(new Error(`There is no program ${id}.`));
      this.options.launch(id, files);
      return Promise.resolve();
    },
    remove: (id) => {
      const { remove } = this.options;
      const app = this.apps.find((one) => one.id === id);
      if (!app) return Promise.reject(new Error(`There is no program ${id}.`));
      if (!remove || app.system) return Promise.reject(new Error(`${app.name} cannot be removed.`));
      remove(id);
      return Promise.resolve();
    },
    onChange: (listener) => {
      this.changed.add(listener);
      return () => void this.changed.delete(listener);
    },
  };

  private readonly associations: AssociationsService = {
    ...HERE,
    typeOf: (path) => Promise.resolve(kindOf(path)),
    appsFor: async (kind) => {
      const chosen = await this.choices.get(kind);
      const able = this.apps.filter(({ opens }) => opens.some((pattern) => takes(pattern, kind)));
      // The person may choose a program that does not say so itself.
      const first = this.apps.filter(({ id }) => id === chosen);
      return [...first, ...able.filter(({ id }) => id !== chosen)];
    },
    choose: (kind, app) => {
      if (app !== undefined && !this.apps.some(({ id }) => id === app))
        return Promise.reject(new Error(`There is no program ${app}.`));
      return this.choices.set(kind, app);
    },
  };
}

function listen<Item>(
  all: Map<string, Set<(item: Item) => void>>,
  key: string,
  listener: (item: Item) => void,
): () => void {
  const own = all.get(key) ?? new Set();
  all.set(key, own.add(listener));
  return () => void own.delete(listener);
}
