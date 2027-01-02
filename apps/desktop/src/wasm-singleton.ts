/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ReactNode } from 'react';
import type { UiContentHost } from '@kgx/host';
import { rewriteUrlForHardenedProxy } from './web-proxy.js';

export interface WasmStandInstance {
  readonly host: UiContentHost;
  render(scene: ReactNode): void;
  registerFont(bytes: Uint8Array): void;
}

const SINGLETON_KEY = '__yuzuDesktopStandWasmPromise';

interface GlobalWithWasm {
  [SINGLETON_KEY]?: Promise<WasmStandInstance>;
}

/**
 * Starts the KGX WebAssembly engine ONCE per browser tab and persists the handle on `globalThis`
 * so Vite HMR updates re-render the React desktop tree atomically without restarting WASM/WebGL2.
 */
export function startStandWasm(
  frame: HTMLElement,
  corsProxyPath?: string,
): Promise<WasmStandInstance> {
  const hostGlobal = globalThis as GlobalWithWasm;
  const existing = hostGlobal[SINGLETON_KEY];
  if (existing) return existing;
  const promise = bootWasm(frame, corsProxyPath).catch((error: unknown) => {
    delete hostGlobal[SINGLETON_KEY];
    throw error;
  });
  hostGlobal[SINGLETON_KEY] = promise;
  return promise;
}

async function bootWasm(frame: HTMLElement, corsProxyPath?: string): Promise<WasmStandInstance> {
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
  const canvas = existing instanceof HTMLCanvasElement ? existing : await findEngineCanvas(before);
  if (canvas.parentElement !== frame) frame.append(canvas);
  const root = createRoot(renderer);
  const rawRegister = Reflect.get(renderer, 'registerFont');
  const registerFont = (bytes: Uint8Array): void => {
    if (typeof rawRegister !== 'function') return;
    try {
      Reflect.apply(rawRegister, renderer, [bytes]);
    } catch {
      // Skip unsupported font binaries.
    }
  };
  await preloadFonts(registerFont);
  const baseHost: UiContentHost = { ...KGX_CONTENT_HOST, ...KGX_WEB_CANVAS_HOST };
  const host: UiContentHost =
    corsProxyPath && typeof window !== 'undefined' && baseHost.renderImage
      ? {
          ...baseHost,
          renderImage: (props, ctx) => {
            const nextSrc = props.src
              ? rewriteUrlForHardenedProxy(props.src, window.location.origin, corsProxyPath)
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

async function preloadFonts(registerFont: (bytes: Uint8Array) => void): Promise<void> {
  try {
    const res = await fetch('/fonts/manifest.json');
    if (!res.ok) return;
    const manifest = (await res.json()) as { readonly core?: readonly string[] };
    const files = manifest.core ?? [];
    const loaded = await Promise.all(
      files.map(async (file) => {
        try {
          const f = await fetch(`/fonts/${file}`);
          return f.ok ? new Uint8Array(await f.arrayBuffer()) : null;
        } catch {
          return null;
        }
      }),
    );
    for (const bytes of loaded) {
      if (bytes) registerFont(bytes);
    }
  } catch {
    // Manifest optional.
  }
}

function waitForStartup<T>(probe: () => T | undefined, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const deadline = performance.now() + 10_000;
    const poll = (): void => {
      try {
        const value = probe();
        if (value !== undefined) {
          resolve(value);
          return;
        }
        if (performance.now() >= deadline) {
          reject(new Error(message));
          return;
        }
        requestAnimationFrame(poll);
      } catch (err) {
        reject(err);
      }
    };
    poll();
  });
}

function waitForWindow(renderer: { setWindowTitle(title: string): void }, title: string) {
  return waitForStartup(() => {
    try {
      renderer.setWindowTitle(title);
      return true;
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      if (!msg.includes('window is not ready')) throw error;
      return undefined;
    }
  }, 'The KazumiGX WASM window did not become ready.');
}

function findEngineCanvas(before: ReadonlySet<Element>): Promise<HTMLCanvasElement> {
  return waitForStartup(() => {
    const canvas = [...document.querySelectorAll('body > canvas')].find((c) => !before.has(c));
    return canvas instanceof HTMLCanvasElement ? canvas : undefined;
  }, 'The KazumiGX WASM engine did not create its canvas.');
}
