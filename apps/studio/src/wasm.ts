/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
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
  started ??= boot(frame);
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
  renderer.init({ webBackend: 'webgl2' });
  const root = createRoot(renderer);
  const canvas = await engineCanvas(before);
  frame.append(canvas);
  // The engine writes its window title to document.title on every frame.
  renderer.setWindowTitle(title);
  return {
    host: { ...KGX_CONTENT_HOST, ...KGX_WEB_CANVAS_HOST },
    render: (scene) => root.render(scene),
  };
}

/** The engine opens its window on a later task; wait for the canvas it appends to <body>. */
async function engineCanvas(before: ReadonlySet<Element>): Promise<HTMLCanvasElement> {
  const deadline = performance.now() + 10_000;
  while (performance.now() < deadline) {
    const canvas = [...document.querySelectorAll('body > canvas')].find((c) => !before.has(c));
    if (canvas instanceof HTMLCanvasElement) return canvas;
    await new Promise(requestAnimationFrame);
  }
  throw new Error('The KazumiGX engine did not create its canvas.');
}
