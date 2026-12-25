// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { KgxUiProvider, SegmentedControl } from '../support/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

it('lets choices be deleted by a button and a key, but never the last one', () => {
  const onDelete = vi.fn();
  const onChange = vi.fn();
  const parent = document.createElement('div');
  document.body.append(parent);
  const root = createRoot(parent);
  const show = (names: readonly string[]) =>
    act(() =>
      root.render(
        <KgxUiProvider>
          <SegmentedControl
            purpose="tabs"
            value="b"
            items={names.map((value) => ({ value, label: value, deleteDisabled: value === 'c' }))}
            onChange={onChange}
            onDelete={onDelete}
            deleteLabel="Close"
          />
        </KgxUiProvider>,
      ),
    );
  const buttons = () => [...parent.querySelectorAll<HTMLElement>('[aria-label="Close"]')];
  const tabs = () => [...parent.querySelectorAll<HTMLElement>('[role="tab"]')];

  show(['a', 'b', 'c']);
  expect(buttons()).toHaveLength(2);
  act(() => buttons()[0]?.click());
  expect(onDelete).toHaveBeenLastCalledWith('a');
  expect(onChange).not.toHaveBeenCalled();
  const press = (tab: HTMLElement | undefined) =>
    act(() => {
      tab?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    });
  press(tabs()[1]);
  expect(onDelete).toHaveBeenLastCalledWith('b');
  press(tabs()[2]);
  expect(onDelete).toHaveBeenCalledTimes(2);

  show(['b']);
  expect(buttons()).toHaveLength(0);
  press(tabs()[0]);
  expect(onDelete).toHaveBeenCalledTimes(2);
  act(() => root.unmount());
  parent.remove();
});
