/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * KGX Native inside the page of a run: the same engine as in a desktop window, with its own layout,
 * text and shaders, compiled to WebAssembly. It draws on a canvas and nothing of it is in the page,
 * so what is where comes from the engine too.
 */

import type { ReactNode } from 'react';
import type { UiContentHost } from '@kgx/host';
import type { TextBox } from './types.js';
import emoji from '../../studio/public/fonts/YuzuColorEmoji.ttf?url';

/** The box that the scene is in. */
export const PAGE = 'parity-page';

/** One element as the engine painted it last. */
interface EngineElement {
  readonly testId?: string;
  readonly text?: string;
  readonly bounds?: Omit<TextBox, 'text'>;
  readonly children?: readonly EngineElement[];
}

export interface Engine {
  readonly host: UiContentHost;
  render(scene: ReactNode): void;
  /** The height of the scene and where its texts are. */
  measure(): { readonly height: number; readonly texts: readonly TextBox[] };
  press(x: number, y: number): void;
  hold(x: number, y: number): void;
}

/** The engine makes its canvas on the page itself, and measures the element that it is put in. */
export async function startEngine(frame: HTMLElement): Promise<Engine> {
  const [{ createRenderer, createRoot }, { KGX_CONTENT_HOST }, { KGX_WEB_CANVAS_HOST }] =
    await Promise.all([
      import('@kgx/react'),
      import('@kgx/renderer-native'),
      import('@kgx/renderer-canvas/web'),
    ]);
  const renderer = createRenderer();
  renderer.init({ webBackend: 'webgl2' });
  frame.append(
    await until(() => {
      try {
        renderer.setWindowTitle(document.title);
      } catch {
        return undefined;
      }
      return document.querySelector('body > canvas') ?? undefined;
    }),
  );
  const font = await fetch(emoji);
  if (!font.ok) throw new Error('No emoji for the engine.');
  // Its type names the bytes of Node; the build for a browser takes these.
  Reflect.apply(renderer.registerFont, renderer, [new Uint8Array(await font.arrayBuffer())]);
  const root = createRoot(renderer);
  return {
    host: { ...KGX_CONTENT_HOST, ...KGX_WEB_CANVAS_HOST },
    render: (scene) => root.render(scene),
    measure() {
      const tree = JSON.parse(renderer.getAutomationTree()) as EngineElement | null;
      const texts: TextBox[] = [];
      let height = 0;
      const visit = ({ testId, text, bounds, children = [] }: EngineElement) => {
        if (testId === PAGE) height = bounds?.height ?? 0;
        const words = text?.trim();
        if (words && bounds && bounds.width > 0) texts.push({ ...bounds, text: words });
        children.forEach(visit);
      };
      if (tree) visit(tree);
      return { height, texts };
    },
    press(x, y) {
      renderer.simulateClick(x, y);
      renderer.simulateMouseMove(0, 899);
    },
    hold(x, y) {
      renderer.simulateMouseMove(x, y);
      renderer.simulateMouseDown(x, y, 0);
    },
  };
}

async function until<T>(find: () => T | undefined): Promise<T> {
  for (let attempt = 0; attempt < 600; attempt++) {
    const found = find();
    if (found) return found;
    await new Promise(requestAnimationFrame);
  }
  throw new Error('The engine did not start.');
}
