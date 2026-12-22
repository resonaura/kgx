/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** One specimen of the Studio gallery at a time, drawn by the renderer that the runner asks for. */

import { createElement, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import * as ui from '@kgx/ui';
import { colorToken, insets, pct, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { Box, KgxUiProvider, type AdaptiveFacts } from '@kgx/ui';
import { mizu } from '@kgx/theme-mizu';
import {
  nativePortal,
  REACT_NATIVE_HOST,
  registerReactNativePorts,
  resolveReactNativeGlView,
  type NativeBackdropProps,
} from '@kgx/renderer-mobile';
import { categories } from '../../studio/src/gallery/index.js';
import type { Specimen } from '../../studio/src/gallery/types.js';
import { parts } from './scenes/index.js';
import type { PageApi, Shown } from './types.js';

function Backdrop({ radius, cornerRadius }: NativeBackdropProps): ReactNode {
  return createElement('div', {
    style: {
      position: 'absolute',
      inset: 0,
      borderRadius: cornerRadius,
      backdropFilter: `blur(${radius}px)`,
    },
  });
}
registerReactNativePorts({ Backdrop, pickFile: async () => null });

/** The gallery, and parts of components that it does not take apart. */
const specimens = new Map<string, Specimen>(
  [...categories('filled'), ...parts].flatMap((category) =>
    category.specimens.map((specimen) => [`${category.id}/${specimen.name}`, specimen] as const),
  ),
);

/** Exports by identity, so what is on the page can be named whatever it was imported as. */
const names = new Map<unknown, string[]>();
for (const [name, value] of Object.entries(ui))
  if (/^[A-Z]/.test(name) && value !== null && ['function', 'object'].includes(typeof value))
    names.set(value, [...(names.get(value) ?? []), name]);

interface Fiber {
  readonly type: unknown;
  readonly elementType: unknown;
  readonly child: Fiber | null;
  readonly sibling: Fiber | null;
}

/** Which components of the library are mounted. React keeps this tree under a private name. */
function mounted(root: Root): string[] {
  const internal: unknown = Reflect.get(root, '_internalRoot');
  const found = new Set<string>();
  const visit = (start: Fiber | null) => {
    for (let fiber = start; fiber; fiber = fiber.sibling) {
      for (const type of [fiber.elementType, fiber.type])
        for (const name of names.get(type) ?? []) found.add(name);
      visit(fiber.child);
    }
  };
  if (typeof internal === 'object' && internal !== null)
    visit(Reflect.get(internal, 'current') as Fiber | null);
  return [...found].sort();
}

/** The same facts for both, so a difference comes from the renderer and not from the device. */
const facts = (width: number): AdaptiveFacts => ({
  window: { width, height: 900 },
  device: width < 600 ? 'phone' : 'desktop',
  input: { available: ['touch', 'keyboard'], active: 'touch', hover: false },
  safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
  keyboard: 0,
  textScale: 1,
  direction: 'ltr',
});

const page: UiStyleSpec = {
  layout: { direction: 'column', padding: insets(16), width: pct(100) },
  material: new SolidMaterial(colorToken('canvas')),
};

let root: Root | undefined;
let shown = '';

// A finger does not put the focus on a button of a phone, and a mouse does in a browser. The
// pointer of a run stands for a finger. Fields still take it.
document.addEventListener('mousedown', (event) => {
  const field = event.target instanceof Element && event.target.closest('input, textarea');
  if (!field && document.body.dataset.renderer === 'mobile') event.preventDefault();
});

const api: PageApi = {
  list: () => [...specimens.keys()],
  show({ id, width, mode, renderer }) {
    const stage = document.getElementById('stage');
    const specimen = specimens.get(id);
    if (!stage || !specimen) throw new Error(`No specimen ${id}`);
    root?.unmount();
    stage.replaceChildren();
    stage.style.width = `${width}px`;
    root = createRoot(stage);
    shown = id;
    const native = renderer === 'mobile';
    document.body.dataset.renderer = renderer;
    const environment = facts(width);
    flushSync(() =>
      root?.render(
        <KgxUiProvider
          design={mizu}
          mode={mode}
          viewportWidth={width}
          viewportHeight={900}
          viewport={{ reducedMotion: true }}
          adaptive={environment}
          {...(native ? { host: REACT_NATIVE_HOST, portal: nativePortal } : {})}
        >
          <Box style={page}>{specimen.render()}</Box>
        </KgxUiProvider>,
      ),
    );
  },
  measure(): Shown {
    const stage = document.getElementById('stage');
    if (!stage || !root) throw new Error('Nothing is shown');
    const texts: Shown['texts'][number][] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      const parent = node.parentElement;
      if (!text || !parent || parent.closest('script,style,svg,[aria-hidden="true"]')) continue;
      if (!parent.checkVisibility({ opacityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const { x, y, width, height } = range.getBoundingClientRect();
      if (width > 0 && height > 0) texts.push({ text, x, y, width, height });
    }
    const { width, height } = stage.getBoundingClientRect();
    return { id: shown, width, height, texts, components: mounted(root) };
  },
};

// It is loaded on the first use, which takes real time that the page's clock does not see.
void resolveReactNativeGlView().then(() => Object.assign(globalThis, { kgxParity: api }));
