/* SPDX-License-Identifier: Apache-2.0. */
import type { Support } from './services.js';

/** A deep link or a file the OS asked the app to open. */
export type LaunchRequest =
  { readonly kind: 'url'; readonly url: string } | { readonly kind: 'file'; readonly path: string };

/** What a later launch of the app passed to the instance holding the lock. */
export interface SecondLaunch {
  readonly argv: readonly string[];
  readonly cwd: string;
}

export interface LifecycleService {
  readonly support: Support;
  /** Runs the before-quit listeners, then quits. Calling it again returns the same promise. */
  quit(): Promise<void>;
  /**
   * Runs once before the app quits, whether from `quit()` or from the OS (the quit command, the
   * last window closing). A returned promise is awaited, for at most the host's quit timeout;
   * a failing listener does not stop the others or the quit. Returns unsubscribe.
   */
  onBeforeQuit(listener: () => void | Promise<void>): () => void;
}

export interface InstanceService {
  readonly support: Support;
  /**
   * Claims the app's single-instance lock. True for the first instance. False when another
   * instance holds it: that instance has received this launch's arguments, and this one should
   * quit.
   */
  requestLock(): Promise<boolean>;
  /** In the instance holding the lock: the arguments and directory of a later launch. */
  onSecondLaunch(listener: (launch: SecondLaunch) => void): () => void;
}

export interface LaunchService {
  readonly support: Support;
  /**
   * Deep links and files the OS asked the app to open: those it started with, later ones, and
   * those a second launch forwarded. Requests that arrive before any listener are kept, in order,
   * for the first one. Returns unsubscribe.
   */
  onOpen(listener: (request: LaunchRequest) => void): () => void;
}

/** Before-quit listeners: each is awaited for at most the timeout, and a failure is reported. */
export class QuitListeners {
  private readonly listeners = new Set<() => void | Promise<void>>();
  private readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    this.timeoutMs = timeoutMs;
  }

  add(listener: () => void | Promise<void>): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Runs every listener at once; resolves when each has settled or timed out. */
  async run(): Promise<void> {
    await Promise.all(
      [...this.listeners].map(async (listener) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          // Started now, not a microtask later: a listener may need to act before quitting goes on.
          await Promise.race([
            listener(),
            new Promise<void>((resolve) => {
              timer = setTimeout(resolve, this.timeoutMs);
            }),
          ]);
        } catch (error) {
          // Quitting goes on: one listener's failure must not keep the app open.
          console.error('A before-quit listener failed:', error);
        } finally {
          clearTimeout(timer);
        }
      }),
    );
  }
}

/** At most this many requests wait for a first listener; later ones are dropped. */
export const MAX_PENDING_LAUNCHES = 256;

/** Fans launch requests out to listeners, keeping early ones for the first listener. */
export class LaunchQueue {
  private readonly pending: LaunchRequest[] = [];
  private readonly listeners = new Set<(request: LaunchRequest) => void>();
  private draining = false;

  push(request: LaunchRequest): void {
    if (this.listeners.size > 0 && !this.draining) {
      this.deliver(request);
      return;
    }
    if (this.pending.length < MAX_PENDING_LAUNCHES) this.pending.push(request);
  }

  subscribe(listener: (request: LaunchRequest) => void): () => void {
    this.listeners.add(listener);
    if (this.pending.length > 0 && !this.draining) {
      // After subscribe returns, so the listener can already hold its unsubscribe.
      this.draining = true;
      queueMicrotask(() => this.drain());
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  private drain(): void {
    while (this.listeners.size > 0) {
      const next = this.pending.shift();
      if (!next) break;
      this.deliver(next);
    }
    this.draining = false;
  }

  private deliver(request: LaunchRequest): void {
    for (const listener of this.listeners) {
      try {
        listener(request);
      } catch (error) {
        // One failing listener must not hide the request from the others.
        queueMicrotask(() => {
          throw error;
        });
      }
    }
  }
}

const MAX_ARGUMENTS = 256;
const MAX_ARGUMENT_LENGTH = 32 * 1024;

/** Validates a second launch received over a socket or IPC; throws on anything else. */
export function parseSecondLaunch(value: unknown): SecondLaunch {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalidLaunch();
  const argv: unknown = Reflect.get(value, 'argv');
  const cwd: unknown = Reflect.get(value, 'cwd');
  if (!Array.isArray(argv) || argv.length > MAX_ARGUMENTS) throw invalidLaunch();
  const strings = argv.map((each: unknown) => {
    if (typeof each !== 'string' || each.length > MAX_ARGUMENT_LENGTH) throw invalidLaunch();
    return each;
  });
  if (typeof cwd !== 'string' || cwd.length > MAX_ARGUMENT_LENGTH) throw invalidLaunch();
  return { argv: strings, cwd };
}

function invalidLaunch(): TypeError {
  return new TypeError('Invalid second launch.');
}
