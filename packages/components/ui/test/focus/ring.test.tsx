// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import { mizu } from '@kgx/theme-mizu';
import { ComboBox, KgxUiProvider } from '@kgx/ui';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

let root: Root;
beforeEach(() => {
  const page = document.createElement('div');
  document.body.append(page);
  root = createRoot(page);
  act(() =>
    root.render(
      <KgxUiProvider host={DOM_HOST_ADAPTER} design={mizu} mode="dark">
        <ComboBox placeholder="Pick" />
      </KgxUiProvider>,
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
});

const input = () => {
  const found = document.querySelector('input');
  if (!found) throw Error('there is no field');
  return found;
};
const ring = () => document.querySelector<HTMLElement>('[role="group"]')?.style.borderWidth;

it('shows a ring around a field that the keyboard came to, until it leaves', () => {
  expect(ring()).toBe('1px');
  act(() => input().focus());
  expect(ring()).toBe('2px');
  act(() => input().blur());
  expect(ring()).toBe('1px');
});

it('shows none for a pointer, which is there already', () => {
  act(() => {
    input().dispatchEvent(new Event('pointerdown', { bubbles: true }));
    input().focus();
  });
  expect(ring()).toBe('1px');
});
