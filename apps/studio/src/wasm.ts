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
import { rewriteUrlForWasmProxy } from './cors-proxy.js';
import { fontBatches, preferredLanguages, type FontManifest } from './fonts.js';

export interface WasmPreview {
  /** The engine's content host, for the provider that wraps each scene. */
  readonly host: UiContentHost;
  render(scene: ReactNode): void;
  /** Registers TrueType/OpenType bytes into the KGX WASM text system when supported. */
  registerFont(bytes: Uint8Array): void;
}

export interface WasmStartOptions {
  /** When set, routes cross-origin `http(s)` image URLs in WASM mode through the Vite CORS proxy. */
  readonly corsProxyPath?: string;
}

let started: Promise<WasmPreview> | undefined;

export function startWasm(frame: HTMLElement, options?: WasmStartOptions): Promise<WasmPreview> {
  if (!started) {
    started = boot(frame, options).catch((error: unknown) => {
      started = undefined;
      throw error;
    });
  }
  return started;
}

async function boot(frame: HTMLElement, options?: WasmStartOptions): Promise<WasmPreview> {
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
  const rawRegister = Reflect.get(renderer, 'registerFont');
  const registerFont = (bytes: Uint8Array): void => {
    if (typeof rawRegister !== 'function') return;
    try {
      Reflect.apply(rawRegister, renderer, [bytes]);
    } catch {
      // Malformed or unsupported font binaries are skipped without failing the app.
    }
  };
  await preloadWasmFonts(registerFont);
  const proxyPath = options?.corsProxyPath;
  const baseHost: UiContentHost = { ...KGX_CONTENT_HOST, ...KGX_WEB_CANVAS_HOST };
  const host: UiContentHost =
    proxyPath && typeof window !== 'undefined' && baseHost.renderImage
      ? {
          ...baseHost,
          renderImage: (props, ctx) => {
            const nextSrc = props.src
              ? rewriteUrlForWasmProxy(props.src, window.location.origin, proxyPath)
              : props.src;
            return baseHost.renderImage!(
              nextSrc === props.src ? props : { ...props, src: nextSrc },
              ctx,
            );
          },
        }
      : baseHost;
  return {
    host,
    render: (scene) => root.render(scene),
    registerFont,
  };
}

async function fetchFontBatch(files: readonly string[]): Promise<Uint8Array[]> {
  const results = await Promise.all(
    files.map(async (file) => {
      try {
        const res = await fetch(`/fonts/${file}`);
        if (!res.ok) return null;
        return new Uint8Array(await res.arrayBuffer());
      } catch {
        return null;
      }
    }),
  );
  const blobs: Uint8Array[] = [];
  for (const bytes of results) {
    if (bytes) blobs.push(bytes);
  }
  return blobs;
}

/** Brings the first fonts before the first frame, so nothing flashes, and the rest behind it. */
async function preloadWasmFonts(registerFont: (bytes: Uint8Array) => void): Promise<void> {
  const bring = async (files: readonly string[]): Promise<void> => {
    for (const bytes of await fetchFontBatch(files)) registerFont(bytes);
  };
  try {
    const res = await fetch('/fonts/manifest.json');
    if (!res.ok) return;
    const [first = [], ...rest] = fontBatches(
      (await res.json()) as FontManifest,
      preferredLanguages(localStorage.getItem('kgx.desktop.shell.v1')),
    );
    await bring(first);
    void (async () => {
      for (const files of rest) await bring(files);
    })();
  } catch {
    // Manifest missing in minimal/test environments.
  }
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
