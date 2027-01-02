/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SkyWorkerRequest, SkyWorkerResponse } from './sky-worker.js';

/**
 * Offloads volumetric FBM sky pixel synthesis onto a dedicated Web Worker with
 * zero-copy `ArrayBuffer` ping-pong, falling back cleanly when Workers are unavailable.
 */
export class SkyWorkerClient {
  private worker: Worker | null = null;
  private recycled: ArrayBuffer | null = null;
  private inFlight = false;
  private failed = false;
  private onFrame: ((width: number, height: number, pixels: Uint8ClampedArray) => void) | null =
    null;

  constructor() {
    if (typeof Worker === 'undefined' || typeof import.meta?.url !== 'string') {
      this.failed = true;
      return;
    }
    try {
      const worker = new Worker(new URL('./sky-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<SkyWorkerResponse>): void => {
        this.inFlight = false;
        const { width, height, buffer } = event.data;
        const pixels = new Uint8ClampedArray(buffer);
        this.onFrame?.(width, height, pixels);
        this.recycled = buffer;
      };
      worker.onerror = (): void => {
        this.failed = true;
        this.inFlight = false;
        this.dispose();
      };
      this.worker = worker;
    } catch {
      this.failed = true;
    }
  }

  get available(): boolean {
    return !this.failed && this.worker !== null;
  }

  setFrameHandler(
    handler: ((width: number, height: number, pixels: Uint8ClampedArray) => void) | null,
  ): void {
    this.onFrame = handler;
  }

  request(frame: Omit<SkyWorkerRequest, 'buffer'>): boolean {
    if (!this.available || !this.worker) return false;
    if (this.inFlight) return true;
    this.inFlight = true;
    const expectedBytes =
      Math.max(16, Math.round(frame.width)) * Math.max(16, Math.round(frame.height)) * 4;
    const transferBuffer =
      this.recycled && this.recycled.byteLength === expectedBytes ? this.recycled : undefined;
    if (transferBuffer) this.recycled = null;
    try {
      if (transferBuffer) {
        this.worker.postMessage({ ...frame, buffer: transferBuffer } satisfies SkyWorkerRequest, [
          transferBuffer,
        ]);
      } else {
        this.worker.postMessage(frame satisfies SkyWorkerRequest);
      }
      return true;
    } catch {
      this.failed = true;
      this.inFlight = false;
      this.dispose();
      return false;
    }
  }

  dispose(): void {
    this.onFrame = null;
    this.recycled = null;
    this.inFlight = false;
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}
