// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What a page does by itself in a browser, and the renderer does for views: found by comparing. */
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BackdropMaterial,
  colorToken,
  createDefaultShaderRegistry,
  DEFAULT_VIEWPORT,
  GradientMaterial,
  minContent,
  oklch,
  pct,
  rgba,
  Theme,
  type UiStyleSpec,
} from '@kgx/ir';
import type { RenderContext, UiContentHost } from '@kgx/host';

vi.mock('react-native', async () => import('react-native-web'));
vi.mock('react-native-svg', () => ({
  SvgXml: ({ xml, color }: { readonly xml: string; readonly color?: string }) => (
    <i data-svg={xml} data-color={color} />
  ),
}));
vi.mock('expo-gl', () => ({}));

const { REACT_NATIVE_CONTENT_HOST, registerReactNativePorts } = await import('../src/host.js');
const { nativeStyle } = await import('../src/host/style.js');
const { ReactNativeCanvas2dElement } = await import('../src/canvas/element.js');

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const context: RenderContext = {
  theme: Theme.default.forAppearance('dark'),
  viewport: { ...DEFAULT_VIEWPORT, width: 390, height: 844 },
  shaderRegistry: createDefaultShaderRegistry(),
};
const host = REACT_NATIVE_CONTENT_HOST as Required<UiContentHost>;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  registerReactNativePorts({ Backdrop: undefined });
});

const show = (node: React.ReactNode) => act(() => root.render(node));
const find = (selector: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`nothing matches ${selector}`);
  return element;
};
const press = (selector: string) => act(() => find(selector).click());

describe('a press', () => {
  const button = (onActivate: () => void, stopPropagation = false) =>
    host.renderPressable({ id: 'button', stopPropagation, onActivate, children: 'Open' }, context);

  it('goes on from a button to the trigger around it', () => {
    const heard: string[] = [];
    show(
      host.renderBox(
        { onPress: () => heard.push('trigger'), children: button(() => heard.push('button')) },
        context,
      ),
    );
    press('#button');
    expect(heard).toEqual(['button', 'trigger']);
  });

  it('ends where a component says so', () => {
    const heard: string[] = [];
    show(
      host.renderBox(
        {
          onPress: () => heard.push('trigger'),
          children: button(() => heard.push('button'), true),
        },
        context,
      ),
    );
    press('#button');
    expect(heard).toEqual(['button']);
  });

  it('does not make a button of the box around a button', () => {
    show(host.renderBox({ onPress: () => undefined, children: button(() => undefined) }, context));
    expect(document.querySelectorAll('[role=button], button')).toHaveLength(1);
  });
});

describe('names for a screen reader', () => {
  it('gives a field the words of its label, without what the label hides', () => {
    show([
      <React.Fragment key="label">
        {host.renderText(
          {
            semantic: 'label',
            htmlFor: 'mail',
            children: [
              'Email',
              <b key="star" aria-hidden children=" *" />,
              <i key="s">{' address'}</i>,
            ],
          },
          context,
        )}
      </React.Fragment>,
      <React.Fragment key="field">
        {host.renderTextInput({ id: 'mail', value: '', placeholder: 'you@company.com' }, context)}
      </React.Fragment>,
    ]);
    expect(find('#mail').getAttribute('aria-label')).toBe('Email address');
  });

  it('gives a group the words of its legend', () => {
    show(
      host.renderBox(
        {
          id: 'group',
          semantic: 'fieldset',
          children: host.renderBox({ semantic: 'legend', children: 'Security' }, context),
        },
        context,
      ),
    );
    expect(find('#group').getAttribute('aria-label')).toBe('Security');
    expect(find('#group').getAttribute('role')).toBe('group');
  });
});

describe('styles', () => {
  const compile = (style: UiStyleSpec, reducedTransparency = false) =>
    nativeStyle(style, { ...context, viewport: { ...context.viewport, reducedTransparency } });

  it('keeps places and spaces that are a part of the parent', () => {
    expect(
      compile({
        layout: { position: 'absolute', inset: { left: pct(72) }, margin: { top: pct(5) } },
      }),
    ).toMatchObject({ left: '72%', marginTop: '5%' });
  });

  it('is no wider than its content when the style says so', () => {
    expect(compile({ layout: { width: minContent } }).alignSelf).toBe('flex-start');
  });

  it('mixes the colours of a gradient as a browser does', () => {
    const gradient = compile({
      material: new GradientMaterial(
        [
          { offset: 0, color: oklch(0.75, 0.15, 25) },
          { offset: 1, color: oklch(0.7, 0.15, 145) },
        ],
        180,
      ),
    });
    const image = String(Reflect.get(gradient, 'backgroundImage'));
    // Halfway from red to green in a browser. As red, green and blue it would be a dull brown.
    expect(image).toMatch(/rgb\(\d+, \d+, \d+\) 50%/);
    expect(image.match(/%/g)).toHaveLength(9);
  });

  it('has no grey between a clear colour and a light one', () => {
    const image = (...colors: Parameters<typeof rgba>[]) =>
      Reflect.get(
        compile({
          material: new GradientMaterial(
            colors.map((color, index) => ({
              offset: index / (colors.length - 1),
              color: rgba(...color),
            })),
            180,
          ),
        }),
        'backgroundImage',
      );
    expect(image([0, 0, 0, 0], [250, 240, 230, 0.5])).toBe(
      'linear-gradient(180deg, rgba(250, 240, 230, 0) 0%, rgba(250, 240, 230, 0.5) 100%)',
    );
    // Between two colours it goes out as the first and comes back as the second.
    expect(image([255, 0, 0, 1], [0, 0, 0, 0], [0, 0, 255, 1])).toBe(
      'linear-gradient(180deg, rgb(255, 0, 0) 0%, rgba(255, 0, 0, 0) 50%, ' +
        'rgba(0, 0, 255, 0) 50%, rgb(0, 0, 255) 100%)',
    );
  });

  it('has dashed borders', () => {
    const border = { width: 1, style: 'dashed', color: rgba(255, 0, 0, 1) } as const;
    expect(compile({ border })).toMatchObject({ borderStyle: 'dashed', borderWidth: 1 });
  });

  it('tints glass as thinly as its material, and covers what it cannot blur', () => {
    const glass = {
      material: new BackdropMaterial({
        blurRadius: 16,
        tintColor: rgba(0, 0, 0, 1),
        tintOpacity: 0.4,
      }),
    };
    expect(compile(glass).backgroundColor).toBe('rgba(0, 0, 0, 0.4)');
    expect(compile(glass, true).backgroundColor).toBe('rgba(0, 0, 0, 1)');
  });
});

describe('drawings', () => {
  it('paint a filled icon in the colour of the text around it', () => {
    show(
      host.renderVector(
        {
          viewWidth: 24,
          viewHeight: 24,
          stroke: 'none',
          fill: 'none',
          paths: [{ d: 'M0 0h9', fill: 'currentColor' }],
          style: { typography: { color: colorToken('critical') } },
        },
        context,
      ),
    );
    expect(find('[data-svg]').dataset.svg).toMatch(/fill="rgb\(\d+, \d+, \d+\)"/);
  });

  it('show an SVG picture that comes as a data address', () => {
    show(
      host.renderImage(
        { src: `data:image/svg+xml;utf8,${encodeURIComponent('<svg id="q"/>')}`, alt: 'Q' },
        context,
      ),
    );
    expect(find('[data-svg]').dataset.svg).toBe('<svg id="q"/>');
  });

  it('fit such a picture by its own size when it does not say how it scales', () => {
    const src = `data:image/svg+xml;base64,${btoa('<svg width="320px" height="180"/>')}`;
    show(host.renderImage({ src, alt: 'Q' }, context));
    expect(find('[data-svg]').dataset.svg).toContain('viewBox="0 0 320 180"');
  });
});

describe('a canvas', () => {
  const draw = () => {
    const frames: string[] = [];
    const canvas = new ReactNativeCanvas2dElement(200, 100, (xml) => frames.push(xml));
    const c2d = canvas.getContext('2d');
    if (!c2d) throw new Error('no context');
    return { canvas, c2d, last: () => (canvas.flush(), frames.at(-1) ?? '') };
  };

  it('forgets the last frame when all of it is cleared, also in points', () => {
    const { c2d, last } = draw();
    c2d.fillRect(0, 0, 10, 10);
    c2d.setTransform(2, 0, 0, 2, 0, 0);
    c2d.clearRect(0, 0, 100, 50);
    c2d.fillRect(1, 1, 3, 3);
    expect(last().match(/<rect/g)).toHaveLength(1);
  });

  it('has the gradients that components draw with', () => {
    const { c2d, last } = draw();
    const radial = c2d.createRadialGradient(50, 50, 10, 50, 50, 40);
    radial.addColorStop(0, 'oklch(0.7 0.1 200)');
    radial.addColorStop(1, '#000');
    c2d.fillStyle = radial;
    c2d.fillRect(0, 0, 100, 100);
    const conic = c2d.createConicGradient(0, 50, 50);
    conic.addColorStop(0, 'rgb(255, 0, 0)');
    conic.addColorStop(1, 'rgb(0, 0, 255)');
    c2d.fillStyle = conic;
    c2d.fillRect(0, 0, 100, 100);
    const xml = last();
    expect(xml).toContain('<radialGradient');
    // It starts at the smaller circle, which SVG counts from the centre.
    expect(xml).toMatch(/offset="25%" stop-color="rgb\(\d+, \d+, \d+\)"/);
    expect(xml.match(/<path d="M50.00 50.00L/g)?.length).toBeGreaterThan(60);
  });

  it('cuts what is drawn after a clip, until it is restored', () => {
    const { c2d, last } = draw();
    c2d.save();
    c2d.rect(0, 0, 10, 10);
    c2d.clip();
    c2d.fillRect(0, 0, 50, 50);
    c2d.restore();
    c2d.fillRect(60, 0, 5, 5);
    const rects = last().match(/<rect[^>]*>/g) ?? [];
    expect(rects[0]).toContain('clip-path');
    expect(rects[1]).not.toContain('clip-path');
  });
});

describe('a window of the system', () => {
  it('writes the way the page does, and not the way the system does', () => {
    show(host.portal(<b id="words">مرحبا</b>, { direction: 'rtl' }));
    const turned: (string | undefined)[] = [];
    for (let at: HTMLElement | null = find('#words'); at; at = at.parentElement)
      turned.push(getComputedStyle(at).direction);
    expect(turned).toContain('rtl');
  });
});

describe('a box that scrolls', () => {
  const rail = (style: UiStyleSpec) =>
    host.renderScrollView(
      { id: 'rail', orientation: 'horizontal', style, children: <b>words</b> },
      context,
    );

  it('is as high as what is in it, and grows only where its style says so', () => {
    show(rail({}));
    expect(getComputedStyle(find('#rail')).flexGrow).toBe('0');
    show(rail({ layout: { flexGrow: 1 } }));
    expect(getComputedStyle(find('#rail')).flexGrow).toBe('1');
  });
});
