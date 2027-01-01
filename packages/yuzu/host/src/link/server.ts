/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { chmod, rm } from 'node:fs/promises';
import { connect, createServer, type Socket } from 'node:net';
import { join } from 'node:path';
import { parseAppMenu } from '@kgx/app';
import type { Plain } from '../port/services.js';
import type { Hub, ShellServices } from '../system/hub.js';
import { linkFolder, Tokens } from './token.js';
import {
  encode,
  isPlain,
  LINK_VERSION,
  LinkError,
  parseSystemDialogRequest,
  reader,
  toShell,
  type EventName,
  type ToProgram,
  type ToShell,
} from './wire.js';

/** What a program needs a permission for. */
export type LinkPermission = 'ipc' | 'desktop';

const SHELL_HOST_TOPICS = new Set([
  'context-menu:open',
  'context-menu:close',
  'drm:content-protected',
  'privacy:request',
  'privacy:activity',
]);

export interface LinkOptions {
  readonly hub: Hub;
  /** The folder of the session for sockets: `$XDG_RUNTIME_DIR`. */
  readonly runtime: string;
  /** The settings of the desktop. A program sees them all and needs a permission to change them. */
  readonly desktop: {
    readonly state: () => Plain;
    readonly change: (change: Plain) => void;
    /** Keeps a secret that no program can read back. */
    readonly keepKey: (key: string | null) => Promise<void>;
    readonly subscribe: (listener: () => void) => () => void;
  };
  readonly may: (app: string, permission: LinkPermission) => boolean;
  readonly report: (message: string) => void;
}

export interface Link {
  readonly path: string;
  /** What a process of this program gets in `YUZU_TOKEN`. */
  readonly token: (app: string) => string;
  /** The programs that are connected. */
  readonly connected: () => readonly string[];
  readonly onChange: (listener: () => void) => () => void;
  /** Asks a program that runs for a window. False where none is connected. */
  readonly open: (app: string, files: readonly string[]) => boolean;
  readonly quit: (app: string) => boolean;
  /** Asks a program that runs what it finds. Null where it does not run or says nothing in time. */
  readonly search: (app: string, query: string, signal: AbortSignal) => Promise<Plain>;
  readonly close: () => Promise<void>;
}

/** Who does not say its name in this time is let go. */
const HELLO_MS = 5000;
/** A program that does not read what it is sent does not fill the memory of the shell. */
const MOST_WAITING = 8 * 1024 * 1024;
const MOST_TOPICS = 256;
const SEARCH_MS = 3000;

const text = (value: Plain | undefined): string => {
  if (typeof value !== 'string') throw new TypeError('A text is missing.');
  return value;
};
const plain = (value: unknown): Plain => {
  const copy: unknown = JSON.parse(JSON.stringify(value));
  if (!isPlain(copy)) throw new TypeError('This cannot be sent.');
  return copy;
};

class Client {
  app = '';
  private services: ShellServices | undefined;
  private readonly stops: (() => void)[] = [];
  private readonly topics = new Map<string, () => void>();
  private readonly asked = new Map<number, (found: Plain) => void>();
  private count = 0;
  private readonly timer: ReturnType<typeof setTimeout>;

  constructor(
    private readonly socket: Socket,
    private readonly tokens: Tokens,
    private readonly options: LinkOptions,
    private readonly greeted: (client: Client) => void,
  ) {
    this.timer = setTimeout(() => this.drop('it does not say who it is'), HELLO_MS);
    const read = reader(toShell, (message) => this.receive(message));
    socket.on('data', (chunk) => {
      try {
        read(chunk);
      } catch (error) {
        this.drop(error instanceof Error ? error.message : String(error));
      }
    });
    // Its end follows as an event of its own.
    socket.on('error', () => undefined);
  }

  event(name: EventName, data: Plain = null): void {
    this.send({ type: 'event', name, data });
  }

  search(query: string, signal: AbortSignal): Promise<Plain> {
    this.count += 1;
    const number = this.count;
    return new Promise((resolve) => {
      const done = (found: Plain): void => {
        clearTimeout(timer);
        signal.removeEventListener('abort', nothing);
        this.asked.delete(number);
        resolve(found);
      };
      const nothing = (): void => done(null);
      const timer = setTimeout(nothing, SEARCH_MS);
      this.asked.set(number, done);
      signal.addEventListener('abort', nothing);
      if (signal.aborted) nothing();
      else this.event('search', [number, query]);
    });
  }

  end(): void {
    clearTimeout(this.timer);
    for (const done of this.asked.values()) done(null);
    for (const stop of [...this.stops, ...this.topics.values()]) stop();
    this.stops.length = 0;
    this.topics.clear();
  }

  private drop(why: string): void {
    this.options.report(`a program${this.app && ` (${this.app})`} is let go: ${why}`);
    this.socket.destroy();
  }

  private send(message: ToProgram): void {
    if (this.socket.destroyed) return;
    this.socket.write(encode(message));
    if (this.socket.writableLength > MOST_WAITING) this.drop('it does not read');
  }

  private receive(message: ToShell): void {
    if (this.socket.destroyed) return;
    if (message.type === 'hello') this.greet(message.token, message.version);
    else if (this.services) this.answer(this.services, message);
    else throw new LinkError('it asks before it says who it is');
  }

  private greet(token: string, version: number): void {
    const app = this.tokens.read(token);
    if (this.services || app === undefined) throw new LinkError('its token is not from here');
    if (version !== LINK_VERSION) throw new LinkError(`it speaks version ${version}`);
    clearTimeout(this.timer);
    const { hub, desktop } = this.options;
    const services = hub.services(app);
    this.app = app;
    this.services = services;
    this.send({ type: 'welcome', app, desktop: desktop.state() });
    this.stops.push(
      desktop.subscribe(() => this.event('desktop', desktop.state())),
      services.settings.onChange((key, value) =>
        this.event('settings', value === undefined ? [key] : [key, value]),
      ),
      services.applicationMenu.onSelect((id) => this.event('menu', id)),
      services.registry.onChange(() => this.event('registry')),
    );
    this.greeted(this);
  }

  private answer(services: ShellServices, { id, name, args }: ToShell & { type: 'call' }): void {
    // `call` may fail at once as well as later.
    Promise.resolve()
      .then(() => this.call(services, name, args))
      .then(
        (value) =>
          this.send({ type: 'done', id, ...(value === undefined ? {} : { value: plain(value) }) }),
        (error: unknown) =>
          this.send({
            type: 'failed',
            id,
            message: error instanceof Error ? error.message : String(error),
          }),
      )
      .catch((error: unknown) => this.drop(String(error)));
  }

  private call(
    services: ShellServices,
    name: (ToShell & { type: 'call' })['name'],
    [first, second, third]: readonly Plain[],
  ): unknown {
    const { settings, applicationMenu, dock, ipc, registry, associations, systemDialogs } =
      services;
    switch (name) {
      case 'settings.get':
        return settings.get(text(first));
      case 'settings.set':
        return settings.set(text(first), second);
      case 'menu.set':
        return applicationMenu.set(parseAppMenu(first));
      case 'dock.badge':
        return dock.setBadge(first === null ? null : text(first));
      case 'dock.progress':
        if (first !== null && typeof first !== 'number')
          throw new TypeError('A progress is a number.');
        return dock.setProgress(first);
      case 'ipc.send': {
        const target = text(first);
        const topic = text(second);
        // To itself or to core shell host channels (context menus, DRM protection, TCC privacy)
        // a program does not need cross-app IPC permission.
        if (target !== this.app && !(target === 'shell' && SHELL_HOST_TOPICS.has(topic))) {
          this.need('ipc');
        }
        return ipc.send(target, topic, third ?? null);
      }
      case 'ipc.listen':
        return this.listen(ipc, text(first), second === true);
      case 'registry.list':
        return registry.list();
      case 'registry.open':
        return registry.open(text(first), Array.isArray(second) ? second.map(text) : []);
      case 'registry.remove':
        return registry.remove(text(first));
      case 'associations.typeOf':
        return associations.typeOf(text(first));
      case 'associations.appsFor':
        return associations.appsFor(text(first));
      case 'associations.choose':
        return associations.choose(text(first), second === undefined ? undefined : text(second));
      case 'desktop.change':
        this.need('desktop');
        return this.options.desktop.change(first ?? null);
      case 'search.found':
        // One that comes too late is not waited for any more.
        return void (typeof first === 'number' && this.asked.get(first)?.(second ?? null));
      case 'desktop.key':
        this.need('desktop');
        return this.options.desktop.keepKey(first === null ? null : text(first));
      case 'dialog.present':
        return systemDialogs.present(parseSystemDialogRequest(first));
    }
  }

  private need(permission: LinkPermission): void {
    if (!this.options.may(this.app, permission))
      throw new Error(`The manifest does not ask for "${permission}".`);
  }

  private listen(ipc: ShellServices['ipc'], topic: string, on: boolean): void {
    this.topics.get(topic)?.();
    this.topics.delete(topic);
    if (!on) return;
    if (this.topics.size >= MOST_TOPICS) throw new Error('It listens to too much.');
    this.topics.set(
      topic,
      ipc.on(topic, (message) => this.event('message', { ...message })),
    );
  }
}

/** Whether somebody answers at the socket. One that is left from a crash answers nobody. */
const answers = (path: string): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = connect({ path });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });

/** Lets the programs of the shell come to it over a socket that is this person's alone. */
export async function openLink(options: LinkOptions): Promise<Link> {
  const folder = await linkFolder(options.runtime);
  const tokens = await Tokens.open(folder);
  const path = join(folder, 'shell.sock');
  if (await answers(path)) throw new Error('Another shell runs in this session.');
  await rm(path, { force: true });
  const clients = new Set<Client>();
  const sockets = new Set<Socket>();
  const listeners = new Set<() => void>();
  const changed = (): void => {
    for (const listener of listeners) listener();
  };
  const of = (app: string): Client | undefined => [...clients].findLast((item) => item.app === app);
  const server = createServer((socket) => {
    sockets.add(socket);
    const client = new Client(socket, tokens, options, (one) => {
      clients.add(one);
      changed();
    });
    socket.once('close', () => {
      sockets.delete(socket);
      client.end();
      if (!clients.delete(client)) return;
      if (of(client.app) === undefined) options.hub.closed(client.app);
      changed();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(path, () => {
      server.off('error', reject);
      resolve();
    });
  });
  server.on('error', (error) => options.report(`the socket of the programs: ${error.message}`));
  await chmod(path, 0o600);
  return {
    path,
    token: (app) => tokens.make(app),
    connected: () => [...new Set([...clients].map(({ app }) => app))].toSorted(),
    onChange: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    open: (app, files) => {
      const client = of(app);
      client?.event('open', files);
      return client !== undefined;
    },
    search: async (app, query, signal) => (await of(app)?.search(query, signal)) ?? null,
    quit: (app) => {
      const all = [...clients].filter((client) => client.app === app);
      for (const client of all) client.event('quit');
      return all.length > 0;
    },
    close: async () => {
      const closed = new Promise<void>((resolve) => server.close(() => resolve()));
      for (const socket of sockets) socket.destroy();
      await closed;
    },
  };
}
