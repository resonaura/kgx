/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { ResolvedIconVariation } from '../appearance.js';
import type { RenderedAllBaseLayers } from '../engine/enclosure.js';

export interface CompositeOptions {
  readonly appearance: 'clear' | 'tinted';
  readonly variation: ResolvedIconVariation;
  readonly tintHex: string;
  readonly tileFraction: number;
  readonly displaySize: number;
  readonly openPlate?: boolean;
}

interface Pixels {
  readonly rgba: Uint8Array | Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

type Work =
  | (Pixels & { readonly kind: 'base'; readonly targetSize: number; readonly tileFraction: number })
  | (Pixels & { readonly kind: 'composite'; readonly options: CompositeOptions });

export type EngineRequest = Work & { readonly id: number };

export type EngineReply =
  | { readonly id: number; readonly kind: 'base'; readonly layers: RenderedAllBaseLayers }
  | { readonly id: number; readonly kind: 'composite'; readonly rgba: Uint8ClampedArray }
  | { readonly id: number; readonly kind: 'error'; readonly message: string };

interface Waiter {
  readonly resolve: (reply: EngineReply) => void;
  readonly reject: (error: Error) => void;
}

/**
 * The TypeScript engine on a thread of its own, for machines without the C++ worker: one icon takes
 * long enough to stop the animations of a shell. Only a built package has the file of the thread;
 * without it `available` is false and the caller draws in place.
 */
export class EngineThread {
  readonly available: boolean;
  private readonly url = new URL('./engine-thread.js', import.meta.url);
  private worker: Worker | null = null;
  private next = 1;
  private readonly waiting = new Map<number, Waiter>();

  constructor() {
    this.available = existsSync(fileURLToPath(this.url));
  }

  async renderAllBase(
    pixels: Pixels,
    targetSize: number,
    tileFraction: number,
  ): Promise<RenderedAllBaseLayers> {
    const reply = await this.send({ ...pixels, kind: 'base', targetSize, tileFraction });
    if (reply.kind !== 'base') throw new Error('The icon thread gave the wrong answer');
    return reply.layers;
  }

  async composite(pixels: Pixels, options: CompositeOptions): Promise<Uint8ClampedArray> {
    const reply = await this.send({ ...pixels, kind: 'composite', options });
    if (reply.kind !== 'composite') throw new Error('The icon thread gave the wrong answer');
    return reply.rgba;
  }

  dispose(): void {
    void this.worker?.terminate();
    this.fail(new Error('The icon thread was disposed'));
  }

  private send(work: Work): Promise<EngineReply> {
    const worker = this.start();
    return new Promise((resolve, reject) => {
      const id = this.next++;
      this.waiting.set(id, { resolve, reject });
      worker.ref(); // Only a drawing thread keeps the program running.
      worker.postMessage({ ...work, id });
    });
  }

  private start(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(this.url);
    worker.on('message', (reply: EngineReply) => {
      const waiter = this.waiting.get(reply.id);
      this.waiting.delete(reply.id);
      if (this.waiting.size === 0) worker.unref();
      if (reply.kind === 'error') waiter?.reject(new Error(reply.message));
      else waiter?.resolve(reply);
    });
    worker.on('error', (error) =>
      this.fail(error instanceof Error ? error : new Error(String(error))),
    );
    worker.on('exit', () => this.fail(new Error('The icon thread ended')));
    this.worker = worker;
    return worker;
  }

  private fail(error: Error): void {
    this.worker = null;
    for (const waiter of this.waiting.values()) waiter.reject(error);
    this.waiting.clear();
  }
}
