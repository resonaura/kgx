/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { EMPTY_SCROLL_METRICS, type ScrollAxisMetrics, type ScrollMetrics } from './style-split.js';

export interface ScrollOverlaySnapshot {
  readonly metrics: ScrollMetrics;
  readonly containerHovered: boolean;
  readonly scrollPulse: number;
}

const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.5;
const sameSizes = (a: ScrollAxisMetrics, b: ScrollAxisMetrics): boolean =>
  near(a.viewportSize, b.viewportSize) && near(a.contentSize, b.contentSize);

/** What a scroll frame knows of its viewport, for the overlays that lie on it. */
export class ScrollFrameStore {
  private snapshot: ScrollOverlaySnapshot = {
    metrics: EMPTY_SCROLL_METRICS,
    containerHovered: false,
    scrollPulse: 0,
  };
  private shape: ScrollOverlaySnapshot = this.snapshot;
  private readonly listeners = new Set<() => void>();
  private rafId: number | null = null;
  private disposed = false;

  getSnapshot = (): ScrollOverlaySnapshot => this.snapshot;

  /** The snapshot as it was when a size or the pointer last changed: scrolling leaves it alone. */
  getShape = (): ScrollOverlaySnapshot => this.shape;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emitNow(): void {
    if (this.disposed) return;
    for (const listener of this.listeners) listener();
  }

  private scheduleEmit(): void {
    if (this.disposed) return;
    if (typeof requestAnimationFrame === 'undefined') {
      this.emitNow();
      return;
    }
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.emitNow();
    });
  }

  updateMetrics(next: ScrollMetrics, immediate: boolean, bumpPulse = false): void {
    const prev = this.snapshot;
    const { vertical, horizontal } = prev.metrics;
    const sized = sameSizes(vertical, next.vertical) && sameSizes(horizontal, next.horizontal);
    const same =
      sized &&
      near(vertical.offset, next.vertical.offset) &&
      near(horizontal.offset, next.horizontal.offset);
    if (same && !bumpPulse) return;
    this.snapshot = {
      metrics: same ? prev.metrics : next,
      containerHovered: prev.containerHovered,
      scrollPulse: bumpPulse ? prev.scrollPulse + 1 : prev.scrollPulse,
    };
    if (!sized) this.shape = this.snapshot;
    if (immediate) this.emitNow();
    else this.scheduleEmit();
  }

  setHovered(hovered: boolean): void {
    if (this.snapshot.containerHovered === hovered) return;
    this.snapshot = { ...this.snapshot, containerHovered: hovered };
    this.shape = this.snapshot;
    this.emitNow();
  }

  activate(): void {
    this.disposed = false;
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
