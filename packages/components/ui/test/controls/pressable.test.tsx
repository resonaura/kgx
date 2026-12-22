// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { colorToken } from '@kgx/ir';
import { Box, KgxUiProvider, Pressable, Text } from '../../src/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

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
});
const show = (node: React.ReactNode) =>
  act(() => root.render(<KgxUiProvider>{node}</KgxUiProvider>));
const byId = (id: string) => container.querySelector<HTMLElement>(`#${id}`);

it('is the same element from the moment a finger lands until it lifts', () => {
  const onActivate = vi.fn();
  show(
    <Pressable
      id="bell"
      onActivate={onActivate}
      style={{
        states: {
          hover: { textColor: colorToken('textPrimary') },
          pressed: { textColor: colorToken('accent') },
        },
      }}
    >
      <Text>Bell</Text>
    </Pressable>,
  );
  const button = byId('bell');
  // A touch enters and presses in one go; no hover comes before it.
  act(() => {
    button?.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    button?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
  });
  expect(byId('bell')).toBe(button);
  act(() => byId('bell')?.click());
  expect(onActivate).toHaveBeenCalledTimes(1);
});

it('keeps what is inside a box when the box gains or loses its text colour', () => {
  const box = (lit: boolean) => (
    <Box style={lit ? { typography: { color: colorToken('accent') } } : undefined}>
      <input id="draft" />
    </Box>
  );
  show(box(false));
  const field = byId('draft');
  show(box(true));
  expect(byId('draft')).toBe(field);
  show(box(false));
  expect(byId('draft')).toBe(field);
});
