/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** One scene at a time, drawn by the renderer that the runner asks for. */

import { createElement, Fragment, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import * as ui from '@kgx/ui';
import { colorToken, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { Box, KgxUiProvider, type AdaptiveFacts, type KgxUiProviderProps } from '@kgx/ui';
import { mizu } from '@kgx/theme-mizu';
import {
  nativePortal,
  REACT_NATIVE_HOST,
  registerReactNativePorts,
  resolveReactNativeGlView,
  type NativeBackdropProps,
} from '@kgx/renderer-mobile';
import { categories } from '../../studio/src/gallery/index.js';
import { ScrollFade } from './fade.js';
import { doubleOutlines } from './outlines.js';
import { spilledTexts } from './spills.js';
import { setTextScale } from './views.js';
import type { Specimen } from '../../studio/src/gallery/types.js';
import { PAGE, startEngine, type Engine } from './engine.js';
import { parts } from './scenes/index.js';
import type { PageApi, Scene, Shown } from './types.js';
import './fonts.css';

function Backdrop({ radius, cornerRadius, tint }: NativeBackdropProps): ReactNode {
  return createElement('div', {
    style: {
      position: 'absolute',
      inset: 0,
      borderRadius: cornerRadius,
      backgroundColor: tint,
      backdropFilter: `blur(${radius}px)`,
    },
  });
}
registerReactNativePorts({ Backdrop, ScrollFade, pickFile: async () => null });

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

const element = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`The page has no #${id}`);
  return found;
};

/** The scene as the application of a phone or of a desktop would have it. */
function scene(
  { id, width, mode, height = 900, condition }: Scene,
  renderer: Partial<KgxUiProviderProps>,
): ReactNode {
  const specimen = specimens.get(id);
  if (!specimen) throw new Error(`No specimen ${id}`);
  const rtl = condition === 'rtl';
  const layout = { ...page.layout, ...(rtl ? { writingDirection: 'rtl' as const } : {}) };
  return (
    <KgxUiProvider
      design={mizu}
      mode={mode}
      viewportWidth={width}
      viewportHeight={900}
      viewport={{
        reducedMotion: true,
        ...(condition === 'contrast' ? { highContrast: true, reducedTransparency: true } : {}),
      }}
      adaptive={{
        ...facts(width),
        ...(condition === 'large' ? { textScale: LARGE } : {}),
        ...(rtl ? { direction: 'rtl' } : {}),
      }}
      {...renderer}
    >
      {renderer.contentHost ? (
        // The root of a window fills it, and what is fixed to the window is placed in the root.
        <Box style={{ layout: { width: pct(100), height: px(height) } }}>
          <Box id={PAGE} style={page}>
            {specimen.render()}
          </Box>
        </Box>
      ) : (
        <Box style={{ ...page, layout }}>{specimen.render()}</Box>
      )}
    </KgxUiProvider>
  );
}

function textsOf(node: Node): Shown['texts'] {
  const texts: Shown['texts'][number][] = [];
  // A focus that came into view may have moved the page. Pictures begin at the stage.
  const stage = element('stage').getBoundingClientRect();
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  for (let each = walker.nextNode(); each; each = walker.nextNode()) {
    const parent = each.parentElement;
    // React has a node for each part of `Step {number}`, and they are one text.
    if (!parent || each.previousSibling instanceof Text) continue;
    let last = each;
    while (last.nextSibling instanceof Text) last = last.nextSibling;
    const range = document.createRange();
    range.setStartBefore(each);
    range.setEndAfter(last);
    const text = range.toString().trim();
    if (!text || parent.closest('script,style,svg,[aria-hidden="true"]')) continue;
    if (!parent.checkVisibility({ opacityProperty: true })) continue;
    const { x, y, width, height } = range.getBoundingClientRect();
    const box = { x, y, width, height };
    if (width > 0 && height > 0 && !scrolledAway(box, parent))
      texts.push({ text, ...box, x: x - stage.left, y: y - stage.top });
  }
  return texts;
}

/** Whether all of a text is outside of a box that cuts off what does not fit in it. */
function scrolledAway(text: Omit<Shown['texts'][number], 'text'>, element: Element): boolean {
  for (let box: Element | null = element; box && box !== document.body; box = box.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(box);
    const { left, top, right, bottom } = box.getBoundingClientRect();
    if (overflowX !== 'visible' && (text.x >= right || text.x + text.width <= left)) return true;
    if (overflowY !== 'visible' && (text.y >= bottom || text.y + text.height <= top)) return true;
  }
  return false;
}

/** Between the third and the fourth step above the usual one on a phone. */
const LARGE = 1.5;

let engine: Engine | undefined;
let turn = 0;

const api: PageApi = {
  list: () => [...specimens.keys()],
  async start() {
    engine = await startEngine(element('engine'));
  },
  show(next) {
    const { id, width, renderer, height = 900 } = next;
    const stage = element('stage');
    root?.unmount();
    root = undefined;
    stage.replaceChildren();
    stage.style.width = `${width}px`;
    shown = id;
    document.body.dataset.renderer = renderer;
    const large = next.condition === 'large';
    setTextScale(large ? LARGE : 1);
    document.documentElement.style.fontSize = large && renderer === 'dom' ? `${LARGE * 100}%` : '';
    if (renderer === 'native') {
      const frame = element('engine');
      frame.style.width = `${width}px`;
      frame.style.height = `${height}px`;
      if (!engine) throw new Error('The engine is not running');
      // With a key of its own nothing of the scene before it is left, such as an open menu.
      const { host } = engine;
      engine.render(<Fragment key={turn++}>{scene(next, { contentHost: host })}</Fragment>);
      return;
    }
    root = createRoot(stage);
    const views = { host: REACT_NATIVE_HOST, portal: nativePortal };
    flushSync(() => root?.render(scene(next, renderer === 'mobile' ? views : {})));
  },
  measure(): Shown {
    if (document.body.dataset.renderer === 'native' && engine) {
      const { height, texts } = engine.measure();
      return {
        id: shown,
        width: element('engine').clientWidth,
        height,
        texts,
        components: [],
        doubled: [],
        spilled: [],
      };
    }
    if (!root) throw new Error('Nothing is shown');
    const { width, height } = element('stage').getBoundingClientRect();
    return {
      id: shown,
      width,
      height,
      texts: textsOf(document.body),
      components: mounted(root),
      doubled: doubleOutlines(),
      spilled: spilledTexts(element('stage')),
    };
  },
  press: (x, y) => engine?.press(x, y),
  hold: (x, y) => engine?.hold(x, y),
};

// It is loaded on the first use, which takes real time that the page's clock does not see.
void resolveReactNativeGlView().then(() => Object.assign(globalThis, { kgxParity: api }));
