// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */
// Real catalogue components driven through the protocol, as a host in another language would.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as ui from '@kgx/ui';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import { act, type ElementType } from 'react';
import { describe, expect, it } from 'vitest';
import { fakeHost } from './support.js';

interface Entry {
  readonly name: string;
  readonly package: string;
  readonly available: boolean;
}

function isCatalogue(value: unknown): value is { readonly components: readonly Entry[] } {
  return (
    typeof value === 'object' && value !== null && Array.isArray(Reflect.get(value, 'components'))
  );
}

const raw: unknown = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../../../bindings/catalogue.json'), 'utf8'),
);
if (!isCatalogue(raw)) throw new Error('bindings/catalogue.json lists no components');

function isComponent(value: unknown): value is ElementType {
  return (
    typeof value === 'function' ||
    (typeof value === 'object' && value !== null && '$$typeof' in value)
  );
}

/** `@kgx/ui`'s catalogue components by name, as a runtime bundle registers them. */
const components: Record<string, ElementType> = {};
for (const entry of raw.components) {
  const exported: unknown = Reflect.get(ui, entry.name);
  if (entry.package === '@kgx/ui' && isComponent(exported)) components[entry.name] = exported;
}

const wrap = (element: React.ReactElement) => (
  <ui.KgxUiProvider mode="dark" host={DOM_HOST_ADAPTER}>
    {element}
  </ui.KgxUiProvider>
);

describe('catalogue components through the protocol', () => {
  it('finds every @kgx/ui catalogue name among the package exports', () => {
    const names = raw.components
      .filter((entry) => entry.package === '@kgx/ui')
      .map((entry) => entry.name);
    expect(names.length).toBeGreaterThan(100);
    expect(names.filter((name) => !(name in components))).toEqual([]);
  });

  it('mounts KgxButton, patches its label and reports presses', () => {
    const host = fakeHost({ components, wrap });
    host.send({
      type: 'mount',
      root: 'r',
      tree: { id: 'save', type: 'KgxButton', props: { label: 'Save' }, events: ['onPress'] },
    });
    const button = () => host.surfaces.get('r')?.container.querySelector('button');
    expect(button()?.textContent).toBe('Save');
    host.send({
      type: 'patch',
      root: 'r',
      seq: 1,
      ops: [{ op: 'set', node: 'save', props: { label: 'Saved' } }],
    });
    expect(button()?.textContent).toBe('Saved');
    act(() => button()?.click());
    expect(host.messages.at(-1)).toMatchObject({
      type: 'event',
      node: 'save',
      name: 'onPress',
      seq: 1,
    });
  });

  it('reports KgxSwitch changes with their value, so the host can patch it back', () => {
    const host = fakeHost({ components, wrap });
    host.send({
      type: 'mount',
      root: 'r',
      tree: {
        id: 'wifi',
        type: 'KgxSwitch',
        props: { checked: false, 'aria-label': 'Wi-Fi' },
        events: ['onCheckedChange'],
      },
    });
    const control = host.surfaces.get('r')?.container.querySelector('[role="switch"]');
    expect(control?.getAttribute('aria-checked')).toBe('false');
    act(() => (control instanceof HTMLElement ? control.click() : undefined));
    expect(host.messages.at(-1)).toMatchObject({
      type: 'event',
      node: 'wifi',
      name: 'onCheckedChange',
      args: [true],
    });
    host.send({
      type: 'patch',
      root: 'r',
      seq: 1,
      ops: [{ op: 'set', node: 'wifi', props: { checked: true } }],
    });
    expect(control?.getAttribute('aria-checked')).toBe('true');
  });
});
