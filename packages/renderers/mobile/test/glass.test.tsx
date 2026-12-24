// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

/** Which native view of `@kgx/glass` stands behind a surface, a bar and a list. */
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BackdropMaterial,
  createDefaultShaderRegistry,
  DEFAULT_VIEWPORT,
  LiquidGlassMaterial,
  Theme,
} from '@kgx/ir';
import type { RenderContext, UiContentHost } from '@kgx/host';

const platform = vi.hoisted(() => ({ OS: 'android', isTV: false }));

vi.mock('react-native', async () => ({
  ...(await import('react-native-web')),
  Platform: {
    get OS() {
      return platform.OS;
    },
    get isTV() {
      return platform.isTV;
    },
  },
}));
vi.mock('react-native-svg', () => ({ SvgXml: () => null }));
vi.mock('expo-gl', () => ({}));
vi.mock('expo-video', () => ({}));

const view = (kind: string) =>
  function View({ children, ref: _ref, style: _style, ...props }: Record<string, unknown>) {
    return React.createElement(
      'i',
      { 'data-view': kind, 'data-props': JSON.stringify(props) },
      children as React.ReactNode,
    );
  };
vi.mock('expo-blur', () => ({ BlurView: view('blur'), BlurTargetView: view('target') }));
vi.mock('expo-glass-effect', () => ({
  GlassView: view('system-glass'),
  isLiquidGlassAvailable: () => true,
  isGlassEffectAPIAvailable: () => true,
}));
vi.mock('@kgx/glass', () => ({
  FadeView: view('fade'),
  ProgressiveView: view('progressive'),
  get SheetView() {
    return platform.OS === 'android' ? view('sheet') : null;
  },
  get SourceView() {
    return platform.OS === 'android' ? view('page') : null;
  },
}));

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const context: RenderContext = {
  theme: Theme.default.forAppearance('dark'),
  viewport: { ...DEFAULT_VIEWPORT, width: 390, height: 844 },
  shaderRegistry: createDefaultShaderRegistry(),
};

let container: HTMLDivElement;
let root: Root;
let host: Required<UiContentHost>;
beforeEach(() => {
  vi.resetModules();
  Object.assign(platform, { OS: 'android', isTV: false });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function register(): Promise<void> {
  const [{ REACT_NATIVE_CONTENT_HOST }, { registerGlassPorts }] = await Promise.all([
    import('../src/host.js'),
    import('../src/glass.js'),
  ]);
  registerGlassPorts();
  host = REACT_NATIVE_CONTENT_HOST as Required<UiContentHost>;
}
const show = (node: React.ReactNode) => act(() => root.render(node));
const views = (kind: string) => [...document.querySelectorAll<HTMLElement>(`[data-view=${kind}]`)];
const propsOf = (element: HTMLElement | undefined): Record<string, unknown> =>
  JSON.parse(element?.dataset.props ?? '{}') as Record<string, unknown>;

const lens = () => host.renderBox({ id: 'lens', style: { material: GLASS } }, context);
const blur = () => host.renderBox({ id: 'blur', style: { material: BLUR } }, context);
const page = (children: React.ReactNode) =>
  host.renderBox({ backdropSource: true, children }, context);
const GLASS = new LiquidGlassMaterial({ blurRadius: 20 });
const BLUR = new BackdropMaterial({ blurRadius: 15 });

describe('glass on Android', () => {
  it('bends the page beside it, with its colour over the blur and not below', async () => {
    await register();
    show([
      <React.Fragment key="page">{page(null)}</React.Fragment>,
      <React.Fragment key="bar">{lens()}</React.Fragment>,
    ]);
    const [sheet] = views('sheet');
    expect(views('sheet')).toHaveLength(1);
    expect(propsOf(sheet)).toMatchObject({ sigma: 6 });
    expect(propsOf(sheet).bevel).toBeGreaterThan(0);
    const tint = sheet?.nextElementSibling;
    expect(tint && getComputedStyle(tint).backgroundColor).toMatch(/^rgba\(.*0\.\d*[1-9]\d*\)$/);
    const surface = document.querySelector('#lens');
    expect(surface && getComputedStyle(surface).backgroundColor).toMatch(
      /^(transparent|rgba\(0, 0, 0, 0(\.0+)?\))$/,
    );
  });

  it('shows the page from inside it, where another blur stays solid', async () => {
    await register();
    show(page([<React.Fragment key="lens">{lens()}</React.Fragment>]));
    expect(views('sheet')).toHaveLength(1);
    show(page([<React.Fragment key="blur">{blur()}</React.Fragment>]));
    expect(views('sheet')).toHaveLength(0);
  });

  it('is a plain blur on a TV', async () => {
    platform.isTV = true;
    await register();
    show([
      <React.Fragment key="page">{page(null)}</React.Fragment>,
      <React.Fragment key="bar">{lens()}</React.Fragment>,
    ]);
    expect(views('sheet')).toHaveLength(0);
    expect(views('blur')).toHaveLength(1);
  });
});

describe('glass on iOS', () => {
  it('is that of the system, which has a colour of its own', async () => {
    platform.OS = 'ios';
    await register();
    show(lens());
    expect(views('system-glass')).toHaveLength(1);
    expect(views('system-glass')[0]?.childElementCount).toBe(0);
  });
});

describe('a blur that grows', () => {
  const bar = () =>
    host.renderProgressiveBlur({ edge: 'top', maxRadius: 24, start: 0.2, style: {} }, context);

  it('is one view that needs a page on Android', async () => {
    await register();
    show(bar());
    expect(views('progressive')).toHaveLength(0);
    show([
      <React.Fragment key="page">{page(null)}</React.Fragment>,
      <React.Fragment key="bar">{bar()}</React.Fragment>,
    ]);
    expect(propsOf(views('progressive')[0])).toEqual({ sigma: 24, start: 0.2, fromTop: true });
  });

  it('knows on iOS whether the page is dark', async () => {
    platform.OS = 'ios';
    await register();
    show(bar());
    expect(propsOf(views('progressive')[0])).toMatchObject({ dark: true });
  });
});

describe('a list', () => {
  it('fades at the ends it asks for, and at none otherwise', async () => {
    await register();
    const list = (props: object) => host.renderScrollView({ children: <b />, ...props }, context);
    show(list({}));
    expect(views('fade')).toHaveLength(0);
    show(list({ shadowSizePx: 24, edges: ['bottom'] }));
    expect(propsOf(views('fade')[0])).toEqual({ size: 24, atStart: false, atEnd: true });
  });
});
