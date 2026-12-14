/* SPDX-License-Identifier: Apache-2.0. */
import type { Writable } from 'node:stream';

export interface OutputLimits {
  readonly maxQueuedBytes?: number;
  readonly maxQueuedFrames?: number;
}

function positive(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 1)
    throw new RangeError(`${name} must be a positive safe integer`);
  return value;
}
function failure(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error), { cause: error });
}

/** One write in flight; callback completion supplies backpressure, including when write returns false. */
export class OutputQueue {
  readonly #output: Writable;
  readonly #onFailure: (error: Error) => void;
  readonly #maxBytes: number;
  readonly #maxFrames: number;
  readonly #queue: Uint8Array[] = [];
  readonly #waiters: { resolve(): void; reject(error: Error): void }[] = [];
  #bytes = 0;
  #frames = 0;
  #busy = false;
  #accepting = true;
  #error: Error | undefined;

  constructor(output: Writable, onFailure: (error: Error) => void, limits: OutputLimits = {}) {
    this.#output = output;
    this.#onFailure = onFailure;
    this.#maxBytes = positive(limits.maxQueuedBytes ?? 16 * 1024 * 1024, 'maxQueuedBytes');
    this.#maxFrames = positive(limits.maxQueuedFrames ?? 1024, 'maxQueuedFrames');
    output.on('error', this.#errored);
    output.on('close', this.#closed);
  }

  readonly #errored = (error: unknown): void => {
    this.#fail(failure(error));
  };
  readonly #closed = (): void => {
    if (this.#accepting || this.#busy || this.#queue.length)
      this.#fail(new Error('Output closed before completion'));
  };

  #fail(error: Error): void {
    if (this.#error) return;
    this.#error = error;
    this.#accepting = false;
    this.#queue.length = 0;
    this.#bytes = 0;
    this.#frames = 0;
    for (const waiter of this.#waiters.splice(0)) waiter.reject(error);
    this.#onFailure(error);
  }

  send(bytes: Uint8Array): void {
    if (this.#error) throw this.#error;
    if (!this.#accepting) throw new Error('Output is no longer accepting frames');
    if (this.#output.destroyed || this.#output.writableEnded) {
      const error = new Error('Output is closed');
      this.#fail(error);
      throw error;
    }
    if (this.#bytes + bytes.length > this.#maxBytes || this.#frames + 1 > this.#maxFrames) {
      const error = new Error('Output queue limit exceeded');
      this.#fail(error);
      throw error;
    }
    this.#queue.push(Uint8Array.from(bytes));
    this.#bytes += bytes.length;
    this.#frames++;
    this.#pump();
    if (this.#error) throw this.#error;
  }

  #pump(): void {
    if (this.#busy || this.#error) return;
    const bytes = this.#queue.shift();
    if (!bytes) {
      for (const waiter of this.#waiters.splice(0)) waiter.resolve();
      return;
    }
    this.#busy = true;
    const complete = (error?: Error | null): void => {
      this.#busy = false;
      if (this.#error) return;
      this.#bytes -= bytes.length;
      this.#frames--;
      if (error) this.#fail(error);
      else this.#pump();
    };
    try {
      this.#output.write(bytes, complete);
    } catch (error) {
      complete(failure(error));
    }
  }

  /** Cancel accepted writes when the channel fails, even if the sink never emits close. */
  abort(error: Error): void {
    this.#fail(error);
  }

  idle(): Promise<void> {
    if (this.#error) return Promise.reject(this.#error);
    if (!this.#busy && !this.#queue.length) return Promise.resolve();
    return new Promise((resolve, reject) => this.#waiters.push({ resolve, reject }));
  }

  /** Stop accepting new messages, then wait for all accepted writes. Does not end the stream. */
  stop(): Promise<void> {
    this.#accepting = false;
    return this.idle();
  }

  /** The transport owner calls this after the writable has finished or closed. */
  detach(): void {
    if (!this.#error && (this.#busy || this.#queue.length))
      throw new Error('Cannot detach an active output queue');
    this.#output.off('error', this.#errored);
    this.#output.off('close', this.#closed);
  }
}
