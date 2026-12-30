/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { SKRSContext2D } from '@napi-rs/canvas';
import { canvasBackend, type CanvasBackend } from './backend.js';
import type { ImgInstance } from '@kgx/react';
import { NativeCanvas2dSurface, SKIA } from './canvas-2d.js';
import type { NativeWebGL2Context } from './webgl/context.js';
import type { ExtractedImageSource } from './webgl/framebuffer.js';
import type { NativeWebGLContextAttributes } from './webgl/types.js';

export type KgxCanvasContextKind = '2d' | 'webgl2' | 'webgl' | 'experimental-webgl';

export interface KgxCanvasRect {
  readonly x: number;
  readonly y: number;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

type CanvasEventListener = (event: Record<string, unknown>) => void;

interface PendingFrame {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
  readonly format: 'rgba' | 'bgra' | 'bgra-bottom-up';
}

const TRANSPARENT_PIXEL = new Uint8Array(4);

function createMiniDocument(backend: CanvasBackend) {
  return {
    createElement: (tag: string) => {
      if (tag.toLowerCase() === 'canvas') return new KgxCanvasElement(300, 150, backend);
      return { tagName: tag.toUpperCase(), style: {} };
    },
    createElementNS: (_ns: string, tag: string) => {
      if (tag.toLowerCase() === 'canvas') return new KgxCanvasElement(300, 150, backend);
      return { tagName: tag.toUpperCase(), style: {} };
    },
  };
}

/**
 * HTML5 `<canvas>`-compatible element for KazumiGX supporting BOTH Skia Canvas 2D
 * (`CanvasRenderingContext2D`) and hardware-accelerated OpenGL Core WebGL 2
 * (`WebGL2RenderingContext`, compatible with Three.js `THREE.WebGLRenderer`).
 */
export class KgxCanvasElement {
  readonly tagName = 'CANVAS';
  readonly nodeName = 'CANVAS';
  readonly style: Record<string, string> = { width: '', height: '', display: 'block' };
  readonly ownerDocument: ReturnType<typeof createMiniDocument>;
  private readonly backend: CanvasBackend;

  private _width: number;
  private _height: number;
  private layoutRect: KgxCanvasRect;
  private contextMode: '2d' | 'webgl2' | null = null;
  private surface2d: NativeCanvas2dSurface | null = null;
  private webgl2: NativeWebGL2Context | null = null;
  private imageTarget: ImgInstance | null = null;
  private lastFrame: PendingFrame | null = null;
  private readonly listeners = new Map<string, Set<CanvasEventListener>>();
  private disposed = false;

  constructor(width = 300, height = 150, backend: CanvasBackend = canvasBackend()) {
    this.backend = backend;
    this.ownerDocument = createMiniDocument(backend);
    this._width = Math.max(1, width | 0);
    this._height = Math.max(1, height | 0);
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
    const next = Math.max(1, Math.round(Number(value) || 1));
    if (next === this._width) return;
    this._width = next;
    this.syncBackingSize();
  }

  get height(): number {
    return this._height;
  }

  set height(value: number) {
    const next = Math.max(1, Math.round(Number(value) || 1));
    if (next === this._height) return;
    this._height = next;
    this.syncBackingSize();
  }

  get clientWidth(): number {
    return this.layoutRect.width || this._width;
  }

  get clientHeight(): number {
    return this.layoutRect.height || this._height;
  }

  get offsetWidth(): number {
    return this.clientWidth;
  }

  get offsetHeight(): number {
    return this.clientHeight;
  }

  getContext(contextId: '2d', options?: Record<string, unknown>): SKRSContext2D | null;
  getContext(
    contextId: 'webgl2' | 'webgl' | 'experimental-webgl',
    options?: NativeWebGLContextAttributes,
  ): NativeWebGL2Context | null;
  getContext(
    contextId: string,
    options?: NativeWebGLContextAttributes | Record<string, unknown>,
  ): SKRSContext2D | NativeWebGL2Context | null;
  getContext(
    contextId: string,
    options?: NativeWebGLContextAttributes | Record<string, unknown>,
  ): SKRSContext2D | NativeWebGL2Context | null {
    if (this.disposed) return null;
    if (contextId === '2d') {
      if (this.contextMode === 'webgl2') return null;
      this.contextMode = '2d';
      if (!this.surface2d) {
        this.surface2d = new NativeCanvas2dSurface(
          this._width,
          this._height,
          (w, h, rgba) => {
            this.presentFrame(w, h, rgba, 'rgba');
          },
          this.backend,
          () => this.imageTarget === null,
        );
      }
      return this.surface2d.context;
    }
    if (contextId === 'webgl2' || contextId === 'webgl' || contextId === 'experimental-webgl') {
      if (this.contextMode === '2d') return null;
      this.contextMode = 'webgl2';
      if (!this.webgl2) {
        this.webgl2 = this.backend.createWebGL2Context(
          this,
          options as NativeWebGLContextAttributes | undefined,
          (w, h, bgra) => {
            this.presentFrame(w, h, bgra, 'bgra-bottom-up');
          },
        );
      }
      return this.webgl2;
    }
    return null;
  }

  getBoundingClientRect(): KgxCanvasRect {
    return this.layoutRect;
  }

  addEventListener(type: string, listener: CanvasEventListener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: CanvasEventListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatchEvent(event: Record<string, unknown> & { readonly type: string }): boolean {
    const set = this.listeners.get(event.type);
    if (!set) return true;
    for (const fn of set) fn(event);
    return true;
  }

  setPointerCapture(_pointerId: number): void {
    // No-op stub for OrbitControls / pointer libraries.
  }

  releasePointerCapture(_pointerId: number): void {
    // No-op stub for OrbitControls / pointer libraries.
  }

  focus(): void {
    this.dispatchEvent({ type: 'focus', target: this });
  }

  blur(): void {
    this.dispatchEvent({ type: 'blur', target: this });
  }

  /** What Skia draws when this canvas is drawn on another one. */
  get [SKIA](): unknown {
    if (!this.surface2d) this.getContext('2d');
    return this.surface2d?.canvas;
  }

  /** Synchronously uploads the current 2D or WebGL2 framebuffer to KGX's GPU image. */
  flush(): void {
    if (this.disposed) return;
    if (this.surface2d) {
      this.surface2d.flushNow();
    } else if (this.webgl2) {
      this.webgl2.presentNow();
    }
  }

  /** Alias matching the cross-platform `UniversalCanvasElement.present()` contract. */
  present(): void {
    this.flush();
  }

  /** Shows pixels that were drawn elsewhere, without a context of this canvas. */
  presentPixels(
    width: number,
    height: number,
    pixels: Uint8Array,
    format: PendingFrame['format'] = 'rgba',
  ): void {
    this.presentFrame(width, height, pixels, format);
  }

  /** Internal helper used by `gl.texImage2D` so any `KgxCanvasElement` works as a WebGL texture. */
  __readRgbaPixels(): ExtractedImageSource | null {
    if (this.surface2d) return this.surface2d.readRgbaPixels();
    if (this.webgl2) {
      const { width, height, bgra } = this.webgl2.readCurrentBgra();
      const rgba = new Uint8Array(bgra.length);
      for (let i = 0; i + 3 < bgra.length; i += 4) {
        rgba[i] = bgra[i + 2] ?? 0;
        rgba[i + 1] = bgra[i + 1] ?? 0;
        rgba[i + 2] = bgra[i] ?? 0;
        rgba[i + 3] = bgra[i + 3] ?? 255;
      }
      return { width, height, pixels: rgba };
    }
    return null;
  }

  toDataURL(mimeType: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png'): string {
    if (this.surface2d) return this.surface2d.toDataURL(mimeType);
    const extracted = this.__readRgbaPixels();
    if (!extracted) return '';
    const tmp = this.backend.createCanvas(extracted.width, extracted.height);
    const ctx = tmp.getContext('2d');
    const clamped = new Uint8ClampedArray(
      extracted.pixels.buffer,
      extracted.pixels.byteOffset,
      extracted.pixels.byteLength,
    );
    ctx.putImageData(new this.backend.ImageData(clamped, extracted.width, extracted.height), 0, 0);
    return tmp.toDataURL(mimeType);
  }

  attachImage(target: ImgInstance | null): void {
    this.imageTarget = target;
    if (!target) return;
    if (this.surface2d) this.surface2d.flushNow();
    else if (this.lastFrame) {
      target.setImagePixels(this.lastFrame.width, this.lastFrame.height, this.lastFrame.pixels, {
        format: this.lastFrame.format,
      });
    } else {
      target.setImagePixels(1, 1, TRANSPARENT_PIXEL, { format: 'rgba' });
    }
  }

  setLayoutBounds(x: number, y: number, width: number, height: number): void {
    this.layoutRect = {
      x,
      y,
      left: x,
      top: y,
      right: x + width,
      bottom: y + height,
      width,
      height,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.surface2d?.dispose();
    this.webgl2?.dispose();
    this.surface2d = null;
    this.webgl2 = null;
    this.imageTarget = null;
    this.lastFrame = null;
    this.listeners.clear();
  }

  private syncBackingSize(): void {
    this.surface2d?.resize(this._width, this._height);
    this.webgl2?.resize(this._width, this._height);
  }

  private presentFrame(
    width: number,
    height: number,
    pixels: Uint8Array,
    format: 'rgba' | 'bgra' | 'bgra-bottom-up',
  ): void {
    if (this.disposed) return;
    this.lastFrame = { width, height, pixels, format };
    this.imageTarget?.setImagePixels(width, height, pixels, { format });
  }
}

export function createNativeCanvas(
  width = 300,
  height = 150,
  backend: CanvasBackend = canvasBackend(),
): KgxCanvasElement {
  return new KgxCanvasElement(width, height, backend);
}

let globalsInstalled = false;

/**
 * Installs lightweight HTML5 canvas globals (`HTMLCanvasElement`, `OffscreenCanvas`, `ImageData`,
 * `requestAnimationFrame`, `document.createElement('canvas')`, `devicePixelRatio`) in the KazumiGX
 * JS runtime so standard web canvas & Three.js libraries work out-of-the-box.
 */
export function installKgxCanvasGlobals(): void {
  if (globalsInstalled) return;
  const backend = canvasBackend();
  globalsInstalled = true;
  const g = globalThis as Record<string, unknown>;
  if (g.HTMLCanvasElement === undefined) g.HTMLCanvasElement = KgxCanvasElement;
  if (g.OffscreenCanvas === undefined) g.OffscreenCanvas = KgxCanvasElement;
  if (g.ImageData === undefined) g.ImageData = backend.ImageData;
  const { readImage, shapes } = backend;
  for (const [name, shape] of Object.entries(shapes ?? {})) g[name] ??= shape;
  if (g.createImageBitmap === undefined && readImage)
    g.createImageBitmap = async (source: Blob) =>
      readImage(new Uint8Array(await source.arrayBuffer()));
  if (g.devicePixelRatio === undefined) g.devicePixelRatio = 2;
  if (g.document === undefined) g.document = createMiniDocument(backend);
  if (g.self === undefined) g.self = globalThis;
  if (typeof g.requestAnimationFrame !== 'function') {
    const FRAME_MS = 1000 / 120;
    let nextRafId = 1;
    let pending = new Map<number, (time: number) => void>();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastTickMs = 0;

    const flushFrame = () => {
      timer = null;
      const now = performance.now();
      lastTickMs = now;
      const batch = pending;
      pending = new Map();
      for (const cb of batch.values()) {
        cb(now);
      }
    };

    const ensureScheduled = () => {
      if (timer !== null || pending.size === 0) return;
      const now = performance.now();
      const target = lastTickMs > 0 ? Math.max(now + 1, lastTickMs + FRAME_MS) : now + FRAME_MS;
      const delay = Math.max(1, Math.min(FRAME_MS, target - now));
      timer = setTimeout(flushFrame, delay);
    };

    g.requestAnimationFrame = (cb: (time: number) => void): number => {
      const id = nextRafId++;
      pending.set(id, cb);
      ensureScheduled();
      return id;
    };
    g.cancelAnimationFrame = (id: number): void => {
      pending.delete(id);
      if (pending.size === 0 && timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };
  }
}
