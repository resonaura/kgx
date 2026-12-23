/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * The KazumiGX engine compiled to WebAssembly, loaded on first use. The engine appends its own
 * canvas to <body>; the Studio moves it into the preview frame, where a ResizeObserver inside
 * the engine keeps the surface sized to the frame. One engine per page: switching back to the
 * DOM renderer hides the frame and keeps the engine for the next switch.
 */

import type { ReactNode } from 'react';
import type { UiContentHost } from '@kgx/host';

export interface WasmPreview {
  /** The engine's content host, for the provider that wraps each scene. */
  readonly host: UiContentHost;
  render(scene: ReactNode): void;
}

let started: Promise<WasmPreview> | undefined;

export function startWasm(frame: HTMLElement): Promise<WasmPreview> {
  if (!started) {
    started = boot(frame).catch((error: unknown) => {
      started = undefined;
      throw error;
    });
  }
  return started;
}

async function boot(frame: HTMLElement): Promise<WasmPreview> {
  const [{ createRenderer, createRoot }, { KGX_CONTENT_HOST }, { KGX_WEB_CANVAS_HOST }] =
    await Promise.all([
      import('@kgx/react'),
      import('@kgx/renderer-native'),
      import('@kgx/renderer-canvas/web'),
    ]);
  const title = document.title;
  const before = new Set(document.querySelectorAll('body > canvas'));
  const renderer = createRenderer();
  if (!renderer.isInitialized()) {
    renderer.init({ webBackend: 'auto' });
  }
  await waitForWindow(renderer, title);
  const existing = frame.querySelector('canvas');
  const canvas = existing instanceof HTMLCanvasElement ? existing : await engineCanvas(before);
  if (canvas.parentElement !== frame) frame.append(canvas);
  const root = createRoot(renderer);
  return {
    host: { ...KGX_CONTENT_HOST, ...KGX_WEB_CANVAS_HOST },
    render: (scene) => root.render(scene),
  };
}

/** Background tabs can suspend animation frames for minutes. Charge only visible time
 * and probe once more on resume before reporting a genuine graphics startup timeout. */
function waitForStartup<T>(probe: () => T | undefined, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    let remaining = 10_000;
    let visibleSince: number | undefined;
    let frame: number | undefined;
    function cleanup() {
      document.removeEventListener('visibilitychange', visibilityChanged);
      if (frame !== undefined) cancelAnimationFrame(frame);
    }
    function poll() {
      frame = undefined;
      if (visibleSince === undefined) return;
      try {
        const result = probe();
        if (result !== undefined) {
          cleanup();
          resolve(result);
          return;
        }
        if (performance.now() - visibleSince >= remaining) throw new Error(message);
        frame = requestAnimationFrame(poll);
      } catch (error) {
        cleanup();
        reject(error);
      }
    }
    function visibilityChanged() {
      if (document.visibilityState === 'hidden') {
        if (visibleSince !== undefined) remaining -= performance.now() - visibleSince;
        visibleSince = undefined;
        if (frame !== undefined) cancelAnimationFrame(frame);
        frame = undefined;
      } else if (visibleSince === undefined) {
        visibleSince = performance.now();
        frame = requestAnimationFrame(poll);
      }
    }
    document.addEventListener('visibilitychange', visibilityChanged);
    if (document.visibilityState !== 'hidden') {
      visibleSince = performance.now();
      poll();
    }
  });
}

/** Wait until async WebGPU/WebGL2 graphics startup finishes and `WEB_WINDOW` is open. */
function waitForWindow(renderer: { setWindowTitle(title: string): void }, title: string) {
  return waitForStartup(() => {
    try {
      renderer.setWindowTitle(title);
      return true;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('window is not ready')) throw error;
      return undefined;
    }
  }, 'The KazumiGX engine window did not become ready.');
}

/** Find the surviving canvas appended to <body> by the engine once its window has opened. */
function engineCanvas(before: ReadonlySet<Element>): Promise<HTMLCanvasElement> {
  return waitForStartup(() => {
    const canvas = [...document.querySelectorAll('body > canvas')].find((c) => !before.has(c));
    return canvas instanceof HTMLCanvasElement ? canvas : undefined;
  }, 'The KazumiGX engine did not create its canvas.');
}
