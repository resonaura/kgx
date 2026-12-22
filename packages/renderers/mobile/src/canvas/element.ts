/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { ReactNativeCanvas2dContext } from './canvas-2d.js';
import type { ReactNativeCanvasRect } from './webgl-canvas.js';

type Listener = (event: Record<string, unknown>) => void;

export class ReactNativeCanvas2dElement {
  readonly tagName = 'CANVAS';
  readonly nodeName = 'CANVAS';
  readonly style: Record<string, string> = { width: '', height: '', display: 'block' };

  private _width: number;
  private _height: number;
  private layoutRect: ReactNativeCanvasRect;
  private ctx2d: ReactNativeCanvas2dContext | null = null;
  private readonly listeners = new Map<string, Set<Listener>>();
  private flushScheduled = false;
  private disposed = false;

  constructor(
    width: number,
    height: number,
    private readonly onSvgFrame: (svgXml: string) => void,
  ) {
    this._width = Math.max(1, Math.round(width || 300));
    this._height = Math.max(1, Math.round(height || 150));
    this.layoutRect = {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: this._width,
      bottom: this._height,
      width: this._width,
      height: this._height,
    };
  }

  get width(): number {
    return this._width;
  }
  set width(value: number) {
    this._width = Math.max(1, Math.round(Number(value) || 1));
  }

  get height(): number {
    return this._height;
  }
  set height(value: number) {
    this._height = Math.max(1, Math.round(Number(value) || 1));
  }

  get clientWidth(): number {
    return this.layoutRect.width || this._width;
  }
  get clientHeight(): number {
    return this.layoutRect.height || this._height;
  }

  getContext(contextId: string): ReactNativeCanvas2dContext | null {
    if (this.disposed || contextId !== '2d') return null;
    if (!this.ctx2d) {
      this.ctx2d = new ReactNativeCanvas2dContext(this, () => this.scheduleFlush());
    }
    return this.ctx2d;
  }

  getBoundingClientRect(): ReactNativeCanvasRect {
    return this.layoutRect;
  }

  setLayoutBounds(x: number, y: number, width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.layoutRect = { x, y, left: x, top: y, right: x + w, bottom: y + h, width: w, height: h };
  }

  addEventListener(type: string, listener: Listener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatchEvent(event: Record<string, unknown> & { readonly type: string }): boolean {
    const set = this.listeners.get(event.type);
    if (!set) return true;
    for (const fn of set) fn(event);
    return true;
  }

  present(): void {
    if (this.disposed || !this.ctx2d) return;
    this.onSvgFrame(this.ctx2d.toSvgMarkup());
  }

  flush(): void {
    this.present();
  }

  dispose(): void {
    this.disposed = true;
    this.listeners.clear();
  }

  private scheduleFlush(): void {
    if (this.disposed || this.flushScheduled) return;
    this.flushScheduled = true;
    queueMicrotask(() => {
      this.flushScheduled = false;
      this.present();
    });
  }
}
