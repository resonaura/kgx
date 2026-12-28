/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { connect, type Socket } from 'node:net';
import type { AppMenuEntry } from '@kgx/app';
import type { AppInfo, IpcMessage, Plain, SystemDialogRequest } from '../port/services.js';
import type { ShellServices } from '../system/hub.js';
import {
  encode,
  isFields,
  LINK_VERSION,
  LinkError,
  parseSystemDialogResponse,
  reader,
  toProgram,
  type CallName,
  type ToProgram,
} from './wire.js';

export interface ShellLink {
  readonly app: string;
  readonly services: ShellServices;
  /** The settings of the desktop, the same value until they change. */
  readonly desktop: {
    readonly state: () => Plain;
    readonly subscribe: (listener: () => void) => () => void;
    readonly change: (change: Plain) => Promise<void>;
    readonly keepKey: (key: string | null) => Promise<void>;
  };
  /** The person opens the program again, perhaps with files. */
  readonly onOpen: (listener: (files: readonly string[]) => void) => () => void;
  readonly onQuit: (listener: () => void) => () => void;
  /** Answers the search of the shell. */
  readonly onSearch: (answer: (query: string) => Promise<Plain>) => () => void;
  readonly close: () => void;
}

export interface ShellLinkOptions {
  readonly path: string;
  readonly token: string;
  readonly report: (message: string) => void;
}

interface Waiting {
  readonly resolve: (value: Plain | undefined) => void;
  readonly reject: (error: Error) => void;
}

const FIRST_MS = 100;
const LAST_MS = 5000;
/** How long a call waits for a shell that is away, as while it starts anew. */
const PATIENCE_MS = 5000;
const HERE = { support: { supported: true } } as const;

const isInfo = (value: unknown): value is AppInfo =>
  isFields(value) &&
  typeof value.id === 'string' &&
  typeof value.name === 'string' &&
  typeof value.system === 'boolean' &&
  [value.categories, value.opens].every(
    (list) => Array.isArray(list) && list.every((item) => typeof item === 'string'),
  );
const infos = (value: Plain | undefined): readonly AppInfo[] => {
  if (!Array.isArray(value) || !value.every(isInfo)) throw new LinkError('These are no programs.');
  return value;
};
const isMessage = (value: Plain): value is Plain & IpcMessage =>
  isFields(value) &&
  typeof value.from === 'string' &&
  typeof value.topic === 'string' &&
  value.data !== undefined;

class Listeners<Item extends readonly unknown[]> {
  protected readonly all = new Set<(...item: Item) => void>();

  get size(): number {
    return this.all.size;
  }

  readonly on: (listener: (...item: Item) => void) => () => void = (
    listener: (...item: Item) => void,
  ): (() => void) => {
    this.all.add(listener);
    return () => void this.all.delete(listener);
  };

  tell(...item: Item): void {
    for (const listener of this.all) listener(...item);
  }
}

/** Keeps what comes before anybody listens: the shell does not wait for a program to begin. */
class Patient<Item extends readonly unknown[]> extends Listeners<Item> {
  private readonly early: Item[] = [];

  override readonly on = (listener: (...item: Item) => void): (() => void) => {
    this.all.add(listener);
    for (const item of this.early.splice(0)) listener(...item);
    return () => void this.all.delete(listener);
  };

  override tell(...item: Item): void {
    if (this.size === 0) this.early.push(item);
    else super.tell(...item);
  }
}

class Program {
  app: string | undefined;
  private socket: Socket | undefined;
  private ready = false;
  private ended = false;
  private wait = FIRST_MS;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private last = 0;
  private readonly waiting = new Map<number, Waiting>();
  private readonly shown = new Map<CallName, Plain>();
  private readonly topics = new Map<string, Listeners<[IpcMessage]>>();
  private look: Plain = null;

  readonly welcomed = new Listeners<[]>();
  readonly lost = new Listeners<[Error]>();
  readonly settings = new Listeners<[string, Plain | undefined]>();
  readonly menu = new Listeners<[string]>();
  readonly registry = new Listeners<[]>();
  readonly desktop = new Listeners<[]>();
  readonly open = new Patient<[readonly string[]]>();
  readonly quit = new Patient<[]>();
  readonly search = new Listeners<[number, string]>();

  constructor(private readonly options: ShellLinkOptions) {
    this.connect();
  }

  state(): Plain {
    return this.look;
  }

  async call(name: CallName, ...args: readonly Plain[]): Promise<Plain | undefined> {
    if (!this.ready) await this.returned();
    return this.ask(name, args);
  }

  /** As `call`, and said again to a shell that comes later. */
  show(name: CallName, value: Plain): Promise<Plain | undefined> {
    this.shown.set(name, value);
    return this.call(name, value);
  }

  listen(topic: string, listener: (message: IpcMessage) => void): () => void {
    const known = this.topics.get(topic);
    const own = known ?? new Listeners<[IpcMessage]>();
    if (!known) {
      this.topics.set(topic, own);
      if (this.ready) this.tell('ipc.listen', topic, true);
    }
    const stop = own.on(listener);
    return () => {
      stop();
      if (own.size > 0 || this.topics.get(topic) !== own) return;
      this.topics.delete(topic);
      if (this.ready) this.tell('ipc.listen', topic, false);
    };
  }

  end(): void {
    this.ended = true;
    clearTimeout(this.timer);
    this.socket?.destroy();
    this.gone(new Error('The link to the shell is closed.'));
  }

  private tell(name: CallName, ...args: readonly Plain[]): void {
    this.ask(name, args).catch((error: unknown) =>
      // With the connection goes the call, and the next connection makes up for it.
      this.ready ? this.options.report(`${name}: ${String(error)}`) : undefined,
    );
  }

  private ask(name: CallName, args: readonly Plain[]): Promise<Plain | undefined> {
    const { socket } = this;
    if (!socket || !this.ready) return Promise.reject(new Error('The shell is away.'));
    this.last += 1;
    const id = this.last;
    const frame = encode({ type: 'call', id, name, args });
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      socket.write(frame);
    });
  }

  private returned(): Promise<void> {
    if (this.ended) return Promise.reject(new Error('The link to the shell is closed.'));
    return new Promise((resolve, reject) => {
      const stop = this.welcomed.on(() => {
        clearTimeout(timer);
        stop();
        resolve();
      });
      const timer = setTimeout(() => {
        stop();
        reject(new Error('The shell is away.'));
      }, PATIENCE_MS);
    });
  }

  private connect(): void {
    const socket = connect({ path: this.options.path });
    this.socket = socket;
    const read = reader(toProgram, (message) => this.receive(message));
    socket.once('connect', () =>
      socket.write(encode({ type: 'hello', version: LINK_VERSION, token: this.options.token })),
    );
    let why = new Error('The shell has let this program go.');
    socket.on('data', (chunk) => {
      try {
        read(chunk);
      } catch (error) {
        why = error instanceof Error ? error : new Error(String(error));
        socket.destroy();
      }
    });
    socket.on('error', (error) => (why = error));
    socket.once('close', () => {
      this.gone(why);
      if (this.ended) return;
      this.timer = setTimeout(() => this.connect(), this.wait);
      this.wait = Math.min(this.wait * 2, LAST_MS);
    });
  }

  private gone(why: Error): void {
    this.ready = false;
    for (const { reject } of this.waiting.values()) reject(why);
    this.waiting.clear();
    this.lost.tell(why);
  }

  private receive(message: ToProgram): void {
    switch (message.type) {
      case 'welcome':
        this.app = message.app;
        this.ready = true;
        this.wait = FIRST_MS;
        this.setLook(message.desktop);
        for (const topic of this.topics.keys()) this.tell('ipc.listen', topic, true);
        for (const [name, value] of this.shown) this.tell(name, value);
        this.welcomed.tell();
        return;
      case 'done':
        this.waiting.get(message.id)?.resolve(message.value);
        this.waiting.delete(message.id);
        return;
      case 'failed':
        this.waiting.get(message.id)?.reject(new Error(message.message));
        this.waiting.delete(message.id);
        return;
      case 'event':
        this.event(message);
    }
  }

  private setLook(look: Plain): void {
    this.look = look;
    this.desktop.tell();
  }

  private event({ name, data }: ToProgram & { type: 'event' }): void {
    switch (name) {
      case 'settings':
        if (Array.isArray(data) && typeof data[0] === 'string')
          this.settings.tell(data[0], data[1]);
        return;
      case 'menu':
        if (typeof data === 'string') this.menu.tell(data);
        return;
      case 'message':
        if (isMessage(data)) this.topics.get(data.topic)?.tell(data);
        return;
      case 'registry':
        this.registry.tell();
        return;
      case 'desktop':
        this.setLook(data);
        return;
      case 'open':
        this.open.tell(Array.isArray(data) ? data.filter((file) => typeof file === 'string') : []);
        return;
      case 'search': {
        const [number, query] = Array.isArray(data) ? data : [];
        if (typeof number === 'number' && typeof query === 'string')
          this.search.tell(number, query);
        return;
      }
      case 'quit':
        this.quit.tell();
    }
  }
}

function servicesOf(program: Program): ShellServices {
  const nothing = async (call: Promise<unknown>): Promise<void> => void (await call);
  return {
    settings: {
      ...HERE,
      get: (key) => program.call('settings.get', key),
      set: (key, value) =>
        nothing(program.call('settings.set', key, ...(value === undefined ? [] : [value]))),
      onChange: program.settings.on,
    },
    applicationMenu: {
      ...HERE,
      set: (menus) => nothing(program.show('menu.set', plainMenu(menus))),
      onSelect: program.menu.on,
    },
    dock: {
      ...HERE,
      setBadge: (badge) => nothing(program.show('dock.badge', badge)),
      setProgress: (part) =>
        part !== null && !(part >= 0 && part <= 1)
          ? Promise.reject(new RangeError('Progress goes from 0 to 1.'))
          : nothing(program.show('dock.progress', part)),
    },
    ipc: {
      ...HERE,
      send: async (to, topic, data) => (await program.call('ipc.send', to, topic, data)) === true,
      on: (topic, listener) => program.listen(topic, listener),
    },
    registry: {
      ...HERE,
      list: async () => infos(await program.call('registry.list')),
      open: (id, files = []) => nothing(program.call('registry.open', id, files)),
      remove: (id) => nothing(program.call('registry.remove', id)),
      onChange: program.registry.on,
    },
    associations: {
      ...HERE,
      typeOf: async (path) => {
        const kind = await program.call('associations.typeOf', path);
        return typeof kind === 'string' ? kind : 'application/octet-stream';
      },
      appsFor: async (kind) => infos(await program.call('associations.appsFor', kind)),
      choose: (kind, app) =>
        nothing(program.call('associations.choose', kind, ...(app === undefined ? [] : [app]))),
    },
    systemDialogs: {
      ...HERE,
      present: async (request) =>
        parseSystemDialogResponse(await program.call('dialog.present', plainDialog(request))),
    },
  };
}

/** What is left out in a menu is not sent. */
const plainMenu = (menus: readonly AppMenuEntry[]): Plain => {
  const copy: Plain = JSON.parse(JSON.stringify(menus));
  return copy;
};

const plainDialog = (request: SystemDialogRequest): Plain => {
  const copy: Plain = JSON.parse(JSON.stringify(request));
  return copy;
};

/**
 * Connects a program to its shell. The program outlives the shell: it connects again to the next
 * one, tells it anew what it shows, and hears its messages as before.
 */
export async function connectShell(options: ShellLinkOptions): Promise<ShellLink> {
  const program = new Program(options);
  const stops: (() => void)[] = [];
  try {
    await new Promise<void>((resolve, reject) => {
      stops.push(program.welcomed.on(resolve), program.lost.on(reject));
    });
  } catch (error) {
    program.end();
    throw error;
  } finally {
    for (const stop of stops) stop();
  }
  return {
    app: program.app ?? '',
    services: servicesOf(program),
    desktop: {
      state: () => program.state(),
      subscribe: program.desktop.on,
      change: async (change) => void (await program.call('desktop.change', change)),
      keepKey: async (key) => void (await program.call('desktop.key', key)),
    },
    onOpen: program.open.on,
    onQuit: program.quit.on,
    onSearch: (answer) =>
      program.search.on((number, query) => {
        answer(query)
          .then((found) => program.call('search.found', number, found))
          .catch((error: unknown) => {
            options.report(`the search: ${String(error)}`);
            // The shell does not have to wait for what will not come.
            program.call('search.found', number, null).catch(() => undefined);
          });
      }),
    close: () => program.end(),
  };
}
