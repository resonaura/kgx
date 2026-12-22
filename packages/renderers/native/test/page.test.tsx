// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * What a page does by itself in a browser, and the renderer does for the engine: found by
 * comparing. The elements of the engine are drawn into a document here, only to look at them.
 */
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  colorToken,
  createDefaultShaderRegistry,
  DEFAULT_VIEWPORT,
  GradientMaterial,
  insets,
  minContent,
  pct,
  px,
  rgba,
  Theme,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostTextProps, RenderContext } from '@kgx/host';
import { KGX_CONTENT_HOST as host } from '../src/host.js';
import { styleFor } from '../src/style.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const context: RenderContext = {
  theme: Theme.default.forAppearance('dark'),
  viewport: { ...DEFAULT_VIEWPORT, width: 390, height: 844 },
  shaderRegistry: createDefaultShaderRegistry(),
};

let page: HTMLElement;
let root: Root;

beforeEach(() => {
  page = document.createElement('main');
  document.body.append(page);
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

const show = (element: React.ReactNode) => act(() => root.render(element));

/** What the engine is given for an element of it. */
function given(element: Element | null | undefined): Record<string, unknown> {
  const key = element && Object.keys(element).find((name) => name.startsWith('__reactProps$'));
  if (!key) throw new Error('No such element');
  return Reflect.get(element, key);
}

const styleOf = (element: Element | null | undefined) =>
  given(element).style as Record<string, unknown>;

/** The engine gives a click to the innermost thing under the pointer, and to nothing around it. */
const click = (element: Element | null) =>
  act(() => (given(element).onClick as (event: object) => void)({ button: 0 }));

const text = (props: HostTextProps) => host.renderText(props, context);
const box = (style: UiStyleSpec, children?: React.ReactNode) =>
  host.renderBox({ style, children }, context);

describe('words', () => {
  it('stand in lines as high as those of a page, whatever says how big they are', () => {
    show(
      <>
        {text({ children: 'by itself' })}
        {text({ style: { typography: { size: 10 } }, children: 'small' })}
        {box({ typography: { size: 20, lineHeight: 1.2 } }, text({ children: 'inside' }))}
      </>,
    );
    const heights = [...page.querySelectorAll('text')].map((each) => styleOf(each).lineHeight);
    expect(heights.map((height) => Math.round(Number(height) * 10) / 10)).toEqual([22.4, 14, 24]);
  });

  it('become a text where they are in a box, and take capitals and a whole line from it', () => {
    show(box({ typography: { uppercase: true, whiteSpace: 'nowrap' } }, ['Ground ', 'floor']));
    const words = page.querySelector('text');
    expect(words?.textContent).toBe('GROUND FLOOR');
    expect(styleOf(words).whiteSpace).toBe('nowrap');
  });

  it('take the colour of the box around them, or that of the theme', () => {
    show(
      <>
        {text({ children: 'alone' })}
        {box({ typography: { color: colorToken('critical') } }, text({ children: 'inside' }))}
      </>,
    );
    const [alone, inside] = page.querySelectorAll('text');
    expect(styleOf(alone).color).toBeTruthy();
    expect(styleOf(inside).color).toBeUndefined();
  });

  it('flow around code, which adds no height to its line', () => {
    const code = text({
      style: {
        layout: { padding: insets(2, 6) },
        border: { width: 1, style: 'solid', color: colorToken('border') },
      },
      children: '@kgx/ir',
    });
    show(
      text({ children: ['Read ', <React.Fragment key="code">{code}</React.Fragment>, ' first.'] }),
    );
    const line = page.querySelector('text');
    expect(styleOf(line)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
    const [, around] = line?.children ?? [];
    expect(styleOf(around)).toMatchObject({ marginTop: -3, marginBottom: -3 });
  });

  it('are spaced by a part of their size', () => {
    show(
      box(
        { typography: { size: 20 } },
        text({ style: { typography: { letterSpacing: 0.1 } }, children: 'Wide' }),
      ),
    );
    expect(styleOf(page.querySelector('text')).letterSpacing).toBeCloseTo(2);
  });
});

describe('presses', () => {
  const button = (onActivate?: () => void, stopPropagation?: boolean) =>
    host.renderPressable({ onActivate, stopPropagation, children: 'Open' }, context);
  const inner = () => page.querySelector('[role="button"]');

  it('go on from a button to the box around it, as in a browser', () => {
    const heard: string[] = [];
    show(
      host.renderBox(
        { onPress: () => heard.push('box'), children: button(() => heard.push('button')) },
        context,
      ),
    );
    click(inner());
    expect(heard).toEqual(['button', 'box']);
  });

  it('are heard once where the engine also tells the box of them', () => {
    const onPress = vi.fn();
    show(host.renderBox({ id: 'around', onPress, children: button() }, context));
    click(inner());
    click(page.firstElementChild);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('stop where something says so', () => {
    const onPress = vi.fn();
    show(host.renderBox({ onPress, children: button(undefined, true) }, context));
    click(inner());
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('styles', () => {
  it('place a thing by a part of the box around it', () => {
    const style = styleFor(
      { layout: { position: 'absolute', inset: { left: pct(72), top: px(-4) } } },
      context,
    );
    expect(style).toMatchObject({ left: '72%', top: -4 });
  });

  it('make a box no wider than what is in it needs', () => {
    expect(styleFor({ layout: { width: minContent } }, context).alignSelf).toBe('flex-start');
  });

  it('keep every stop of a gradient', () => {
    const stops = Array.from({ length: 7 }, (_, ix) => ({
      offset: ix / 6,
      color: rgba(ix * 40, 0, 0, 1),
    }));
    const { background } = styleFor({ material: new GradientMaterial(stops, 90) }, context);
    expect(background).toMatchObject({ type: 'linear-gradient', angle: 90 });
    expect(Reflect.get(Object(background), 'stops')).toHaveLength(7);
  });
});
