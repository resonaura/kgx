/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

const INPUT_QUIET_MS = 500;
const PASSIVE_INPUT_EVENTS = ['pointermove', 'wheel'] as const;

type InputTarget = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

/**
 * Deduplicated FIFO scheduler that runs at most one uncached WebGL backdrop
 * compile per frame and pauses while a pointer button is held down or input
 * is active, so synchronous `readPixels` / `toDataURL` bursts never hitch
 * window drags, resizes, slider scrubs, or scrolls.
 */
export class ShaderCompileQueue<T extends object> {
  private readonly pending = new Map<T, () => void>();
  private readonly target: InputTarget | undefined;
  private rafId: number | null = null;
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private busyUntil = 0;
  private pointerDown = false;
  private listening = false;
  private readonly onPointerDown = (): void => {
    this.pointerDown = true;
    this.busyUntil = Date.now() + INPUT_QUIET_MS;
  };
  private readonly onPointerUp = (): void => {
    this.pointerDown = false;
    this.busyUntil = Date.now() + INPUT_QUIET_MS;
    if (this.pending.size > 0) this.schedule(INPUT_QUIET_MS);
  };
  private readonly markBusy = (ev?: Event): void => {
    if (this.pointerDown && ev && 'buttons' in ev && ev.buttons === 0) {
      this.pointerDown = false;
    }
    this.busyUntil = Date.now() + INPUT_QUIET_MS;
  };

  constructor(target?: InputTarget) {
    this.target = target;
  }

  enqueue(key: T, task: () => void): void {
    this.pending.set(key, task);
    this.attachInputListeners();
    this.schedule();
  }

  cancel(key: T): void {
    this.pending.delete(key);
    if (this.pending.size === 0) {
      this.clearTimer();
      this.detachInputListeners();
    }
  }

  clear(): void {
    this.pending.clear();
    this.clearTimer();
    this.detachInputListeners();
  }

  private attachInputListeners(): void {
    if (this.listening || !this.target) return;
    this.listening = true;
    const opts = { capture: true, passive: true } as const;
    this.target.addEventListener('pointerdown', this.onPointerDown, opts);
    this.target.addEventListener('pointerup', this.onPointerUp, opts);
    this.target.addEventListener('pointercancel', this.onPointerUp, opts);
    for (const ev of PASSIVE_INPUT_EVENTS) {
      this.target.addEventListener(ev, this.markBusy, opts);
    }
  }

  private detachInputListeners(): void {
    if (!this.listening || !this.target) return;
    this.listening = false;
    this.pointerDown = false;
    this.target.removeEventListener('pointerdown', this.onPointerDown, true);
    this.target.removeEventListener('pointerup', this.onPointerUp, true);
    this.target.removeEventListener('pointercancel', this.onPointerUp, true);
    for (const ev of PASSIVE_INPUT_EVENTS) {
      this.target.removeEventListener(ev, this.markBusy, true);
    }
  }

  private schedule(delayMs?: number): void {
    if (this.rafId !== null || this.timerId !== null) return;
    if (delayMs !== undefined && delayMs > 0) {
      this.timerId = setTimeout(() => {
        this.timerId = null;
        this.drainOne();
      }, delayMs);
      return;
    }
    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(() => {
        this.rafId = null;
        this.drainOne();
      });
    } else {
      this.timerId = setTimeout(() => {
        this.timerId = null;
        this.drainOne();
      }, 16);
    }
  }

  private clearTimer(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
    if (this.timerId !== null) clearTimeout(this.timerId);
    this.rafId = null;
    this.timerId = null;
  }

  private drainOne(): void {
    if (this.pending.size === 0) {
      this.detachInputListeners();
      return;
    }
    if (this.pointerDown) return;
    const waitMs = this.busyUntil - Date.now();
    if (waitMs > 0) {
      this.schedule(waitMs);
      return;
    }
    const next = this.pending.entries().next();
    if (next.done) return;
    const [key, task] = next.value;
    this.pending.delete(key);
    task();
    if (this.pending.size > 0) this.schedule();
    else this.detachInputListeners();
  }
}
