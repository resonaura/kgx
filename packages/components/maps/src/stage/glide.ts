/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MapPoint } from './stage.js';

interface Step extends MapPoint {
  readonly at: number;
}
/** How long the hand is remembered to tell its speed, and how fast that is spent. */
const MEMORY_MS = 90;
const SPEND_MS = 325;
const SLOWEST = 0.02;

/** Lets a map go on after the hand has left it. */
export class Glide {
  readonly #move: (by: MapPoint) => void;
  #steps: Step[] = [];
  #frame: number | undefined;

  constructor(move: (by: MapPoint) => void) {
    this.#move = move;
  }

  feel(by: MapPoint, at: number): void {
    this.#steps = [...this.#steps.filter((step) => at - step.at < MEMORY_MS), { ...by, at }];
  }

  go(at: number): void {
    const recent = this.#steps.filter((step) => at - step.at < MEMORY_MS);
    this.#steps = [];
    const [first] = recent;
    if (!first || recent.length < 2) return;
    const time = Math.max(16, at - first.at);
    // The first step came before the time that is counted.
    const sum = recent.slice(1).reduce((all, one) => ({ x: all.x + one.x, y: all.y + one.y }), {
      x: 0,
      y: 0,
    });
    let speed: MapPoint = { x: sum.x / time, y: sum.y / time };
    let last = performance.now();
    const step = (now: number): void => {
      const passed = Math.min(50, Math.max(0, now - last));
      last = now;
      this.#move({ x: speed.x * passed, y: speed.y * passed });
      const left = Math.exp(-passed / SPEND_MS);
      speed = { x: speed.x * left, y: speed.y * left };
      this.#frame =
        Math.hypot(speed.x, speed.y) > SLOWEST ? requestAnimationFrame(step) : undefined;
    };
    this.#frame = requestAnimationFrame(step);
  }

  stop(): void {
    this.#steps = [];
    if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);
    this.#frame = undefined;
  }
}
