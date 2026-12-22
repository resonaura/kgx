// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

/**
 * Every public component of `@kgx/ui`, drawn through the React Native host at a phone, a tablet
 * and a narrow-pane size. The browser host is replaced by one that throws, so a leaf that would
 * crash on a phone fails here.
 *
 * A new export is covered by itself. One that cannot be drawn alone goes into `exceptions.json`
 * with a reason, and leaves it again as soon as it can.
 */
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { UiHostAdapter } from '@kgx/host';
import { catalogue, fixtureProps, type CatalogueComponent } from './props.js';

vi.mock('react-native', async () => import('react-native-web'));
vi.mock('react-native-svg', () => ({ SvgXml: () => null }));
vi.mock('expo-gl', () => ({}));

const { REACT_NATIVE_CONTENT_HOST } = await import('@kgx/renderer-mobile');
const ui: Readonly<Record<string, unknown>> = await import('../../src/index.js');

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const EXCEPTIONS = resolve(import.meta.dirname, 'exceptions.json');
const exceptions = JSON.parse(readFileSync(EXCEPTIONS, 'utf8')) as Record<string, string>;
const update = process.env.KGX_PARITY_UPDATE === '1';

const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 1180, height: 820 },
  { name: 'pane', width: 240, height: 600 },
] as const;

const BROWSER_ONLY = new Proxy<Partial<UiHostAdapter>>(
  { target: 'custom' },
  {
    get(target, key) {
      if (key in target) return Reflect.get(target, key);
      if (typeof key === 'string' && key.startsWith('render')) {
        return key === 'renderShaderDefs'
          ? undefined
          : () => {
              throw new Error(`browser-only leaf: ${key}`);
            };
      }
      return undefined;
    },
  },
);

function find(name: string): React.ElementType | undefined {
  let value: unknown = ui;
  for (const part of name.split('.')) {
    if ((typeof value !== 'object' && typeof value !== 'function') || value === null)
      return undefined;
    value = Reflect.get(value, part);
  }
  return value as React.ElementType | undefined;
}

class Boundary extends React.Component<
  { readonly report: (error: unknown) => void; readonly children: React.ReactNode },
  { readonly failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    this.props.report(error);
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Draws one component at every size and returns the first thing that went wrong. */
function draw(component: CatalogueComponent): string | undefined {
  const Component = find(component.name);
  if (!Component) return 'not exported by the package entry';
  const Provider = ui.KgxUiProvider as React.ElementType;
  let failure: string | undefined;
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container, { onCaughtError: () => {}, onUncaughtError: () => {} });
  try {
    for (const size of SIZES) {
      if (failure) break;
      act(() =>
        root.render(
          <Provider
            mode="dark"
            host={BROWSER_ONLY}
            contentHost={REACT_NATIVE_CONTENT_HOST}
            viewportWidth={size.width}
            viewportHeight={size.height}
          >
            <Boundary
              key={size.name}
              report={(error) => {
                failure ??= error instanceof Error ? error.message : String(error);
              }}
            >
              <Component {...fixtureProps(component)} />
            </Boundary>
          </Provider>,
        ),
      );
    }
  } catch (error) {
    failure ??= error instanceof Error ? error.message : String(error);
  } finally {
    act(() => root.unmount());
    container.remove();
  }
  return failure?.split('\n')[0];
}

const components = catalogue.components.filter((component) => component.package === '@kgx/ui');

describe('React Native coverage of @kgx/ui', () => {
  const failures: Record<string, string> = {};
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});

  it.each(components.map((component) => [component.name, component] as const))(
    '%s',
    (name, component) => {
      const failure = draw(component);
      if (failure) failures[name] = failure;
      if (update) return;
      const known = exceptions[name];
      if (known === undefined) expect(failure).toBeUndefined();
      // An exception that draws again is out of date. Rerun with KGX_PARITY_UPDATE=1.
      else expect(failure, `${name} draws now; drop its exception`).toBeDefined();
      // Nothing may be excused for reaching the browser's renderer.
      expect(failure ?? '').not.toMatch(/browser-only leaf/);
    },
  );

  it('has no exception for a component that is gone', () => {
    const names = new Set(components.map((component) => component.name));
    expect(Object.keys(exceptions).filter((name) => !names.has(name))).toEqual([]);
  });

  afterAll(() => {
    if (!update) return;
    // Written reasons stay. A new failure starts with its message, to be replaced by one.
    const sorted = Object.fromEntries(
      Object.entries(failures)
        .toSorted(([a], [b]) => a.localeCompare(b))
        .map(([name, message]) => [name, exceptions[name] ?? message]),
    );
    writeFileSync(EXCEPTIONS, `${JSON.stringify(sorted, null, 2)}\n`);
  });
});
