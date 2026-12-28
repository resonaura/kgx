/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/*
 * Measures what a page does. A browser tells a page nothing of the time it takes, so this stands
 * between the page and the ways by which the browser calls it: frames, timers, messages and events.
 * It has to be there before anything else is, because others keep the functions they once found.
 * What is not seen: the work of promises that no such call started, and all that the browser does
 * itself.
 */

/** `page` is the desktop, `engine` is what draws it. The rest are the names of programs. */
export type Owner = string;
export const PAGE: Owner = 'page';
export const ENGINE: Owner = 'engine';

export type WorkKind = 'frame' | 'timer' | 'message' | 'event' | 'idle';

export interface Work {
  ms: number;
  /** How often the browser called it. */
  calls: number;
}

export interface Call {
  readonly owner: Owner;
  readonly kind: WorkKind;
  readonly ms: number;
}

export interface MeteredWorker {
  readonly id: number;
  readonly url: string;
  readonly name: string;
  readonly started: number;
  readonly end: () => void;
}

export interface Kept {
  readBytes: number;
  writtenBytes: number;
  reads: number;
  writes: number;
}

type Callback = (this: unknown, ...args: unknown[]) => unknown;

const isCallback = (value: unknown): value is Callback => typeof value === 'function';

/** The engine is WebAssembly, and what it gives the browser to call has this mark of its tools. */
const ownerOf = (callback: object): Owner => ('_wbg_cb_unref' in callback ? ENGINE : PAGE);

export class PageMeter {
  readonly started = Date.now();
  readonly work = new Map<Owner, Work>();
  readonly workers = new Map<number, MeteredWorker>();
  /** The memories of WebAssembly, which are no part of what a script has. */
  readonly memories = new Set<WebAssembly.Memory>();
  /** What the page keeps in the browser from one visit to the next. */
  readonly kept: Kept = { readBytes: 0, writtenBytes: 0, reads: 0, writes: 0 };
  private readonly listeners = new Set<(call: Call) => void>();
  private depth = 0;
  private claimed = 0;
  private nextWorker = 1;
  private installed = false;

  /** Whether anything is measured here. */
  get on(): boolean {
    return this.installed;
  }

  /** Hears of each call, until the returned function is called. */
  readonly hear = (listener: (call: Call) => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** A program drew itself for so long, within what the browser has called just now. */
  readonly claim = (owner: Owner, ms: number): void => {
    this.count(owner, ms, 1);
    if (this.depth > 0) this.claimed += ms;
  };

  private count(owner: Owner, ms: number, calls: number): void {
    const known = this.work.get(owner);
    if (known) {
      known.ms += ms;
      known.calls += calls;
    } else this.work.set(owner, { ms, calls });
  }

  /** The same function, whose time counts. One within another counts once. */
  wrap(callback: Callback, kind: WorkKind): Callback {
    const owner = ownerOf(callback);
    const enter = (): number => {
      this.depth += 1;
      return performance.now();
    };
    const leave = (from: number): void => {
      this.depth -= 1;
      if (this.depth > 0) return;
      const ms = Math.max(0, performance.now() - from - this.claimed);
      this.claimed = 0;
      this.count(owner, ms, 1);
      for (const listener of this.listeners) listener({ owner, kind, ms });
    };
    return function metered(this: unknown, ...args: unknown[]): unknown {
      const from = enter();
      try {
        return Reflect.apply(callback, this, args);
      } finally {
        leave(from);
      }
    };
  }

  /** Stands before the functions of this page. It is done once, and stays. */
  install(scope: object = globalThis): void {
    if (this.installed) return;
    this.installed = true;
    this.calls(scope);
    this.events(Reflect.get(scope, 'EventTarget'));
    for (const name of ['MessagePort', 'Worker']) this.messages(Reflect.get(scope, name));
    this.threads(scope);
    this.storage(Reflect.get(scope, 'Storage'));
    this.assembly(Reflect.get(scope, 'WebAssembly'));
  }

  private replace(owner: object, name: string, make: (native: Callback) => Callback): void {
    const native: unknown = Reflect.get(owner, name);
    if (!isCallback(native)) return;
    Object.defineProperty(owner, name, {
      value: make(native),
      configurable: true,
      writable: true,
    });
  }

  private calls(scope: object): void {
    const wraps = (name: string, kind: WorkKind): void =>
      this.replace(
        scope,
        name,
        (native) =>
          (first, ...rest) =>
            Reflect.apply(native, scope, [
              isCallback(first) ? this.wrap(first, kind) : first,
              ...rest,
            ]),
      );
    wraps('requestAnimationFrame', 'frame');
    wraps('requestIdleCallback', 'idle');
    wraps('setTimeout', 'timer');
    wraps('setInterval', 'timer');
  }

  private events(target: unknown): void {
    if (typeof target !== 'function') return;
    const proto: unknown = target.prototype;
    if (typeof proto !== 'object' || proto === null) return;
    // The same listener stays the same one, so that it is heard once and can be taken away.
    const known = new WeakMap<object, Callback>();
    const metered = (listener: unknown): unknown => {
      if (listener === null || (typeof listener !== 'object' && typeof listener !== 'function'))
        return listener;
      const before = known.get(listener);
      if (before) return before;
      const made = this.wrap(
        isCallback(listener)
          ? listener
          : (...args) => {
              const handle: unknown = Reflect.get(listener, 'handleEvent');
              return isCallback(handle) ? Reflect.apply(handle, listener, args) : undefined;
            },
        'event',
      );
      known.set(listener, made);
      return made;
    };
    this.replace(
      proto,
      'addEventListener',
      (native) =>
        function add(this: unknown, type: unknown, listener: unknown, ...rest: unknown[]) {
          return Reflect.apply(native, this ?? globalThis, [type, metered(listener), ...rest]);
        },
    );
    this.replace(
      proto,
      'removeEventListener',
      (native) =>
        function remove(this: unknown, type: unknown, listener: unknown, ...rest: unknown[]) {
          const own =
            typeof listener === 'object' || typeof listener === 'function'
              ? listener && known.get(listener)
              : undefined;
          // One from before the meter came is still there under its own name.
          if (own) Reflect.apply(native, this ?? globalThis, [type, own, ...rest]);
          return Reflect.apply(native, this ?? globalThis, [type, listener, ...rest]);
        },
    );
  }

  /** `onmessage`, by which most ports and threads are heard. */
  private messages(target: unknown): void {
    if (typeof target !== 'function') return;
    const proto: unknown = target.prototype;
    if (typeof proto !== 'object' || proto === null) return;
    const native = Object.getOwnPropertyDescriptor(proto, 'onmessage');
    const { get, set } = native ?? {};
    if (!get || !set) return;
    const own = new WeakMap<object, unknown>();
    const wrap = (callback: Callback): Callback => this.wrap(callback, 'message');
    Object.defineProperty(proto, 'onmessage', {
      configurable: true,
      enumerable: true,
      get(this: object) {
        return own.has(this) ? own.get(this) : Reflect.apply(get, this, []);
      },
      set(this: object, value: unknown) {
        own.set(this, value);
        Reflect.apply(set, this, [isCallback(value) ? wrap(value) : value]);
      },
    });
  }

  private threads(scope: object): void {
    const native: unknown = Reflect.get(scope, 'Worker');
    if (typeof native !== 'function') return;
    const { workers } = this;
    const next = (): number => this.nextWorker++;
    const metered = new Proxy(native, {
      construct(target, args: unknown[], self) {
        const worker: unknown = Reflect.construct(target, args, self);
        if (typeof worker !== 'object' || worker === null) throw new TypeError('No worker.');
        const id = next();
        const [url, options] = args;
        const name: unknown =
          typeof options === 'object' && options !== null ? Reflect.get(options, 'name') : '';
        const terminate: unknown = Reflect.get(worker, 'terminate');
        const end = (): void => {
          workers.delete(id);
          if (isCallback(terminate)) Reflect.apply(terminate, worker, []);
        };
        Object.defineProperty(worker, 'terminate', { value: end, configurable: true });
        workers.set(id, {
          id,
          url: String(url),
          name: typeof name === 'string' ? name : '',
          started: Date.now(),
          end,
        });
        return worker;
      },
    });
    Object.defineProperty(scope, 'Worker', {
      value: metered,
      configurable: true,
      writable: true,
    });
  }

  /** A sign in the storage of a page takes two bytes. */
  private storage(target: unknown): void {
    if (typeof target !== 'function') return;
    const proto: unknown = target.prototype;
    if (typeof proto !== 'object' || proto === null) return;
    const { kept } = this;
    this.replace(
      proto,
      'getItem',
      (native) =>
        function read(this: unknown, ...args: unknown[]) {
          const text = Reflect.apply(native, this, args);
          kept.reads += 1;
          if (typeof text === 'string') kept.readBytes += text.length * 2;
          return text;
        },
    );
    this.replace(
      proto,
      'setItem',
      (native) =>
        function write(this: unknown, ...args: unknown[]) {
          const done = Reflect.apply(native, this, args);
          kept.writes += 1;
          kept.writtenBytes += String(args[1]).length * 2;
          return done;
        },
    );
  }

  private assembly(target: unknown): void {
    if (typeof target !== 'object' || target === null) return;
    const { memories } = this;
    const look = (made: unknown): void => {
      if (typeof made !== 'object' || made === null) return;
      const one: unknown = Reflect.get(made, 'instance') ?? made;
      if (!(one instanceof WebAssembly.Instance)) return;
      for (const part of Object.values(one.exports))
        if (part instanceof WebAssembly.Memory) memories.add(part);
    };
    for (const name of ['instantiate', 'instantiateStreaming']) {
      this.replace(
        target,
        name,
        (native) =>
          async function instantiate(...args: unknown[]) {
            const made = await Reflect.apply(native, target, args);
            look(made);
            return made;
          },
      );
    }
  }
}

/** The one of this page. It measures nothing until it is installed. */
export const pageMeter = new PageMeter();
