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

it('hides the button of a choice for as long as the lens is dragged', () => {
  const parent = document.createElement('div');
  document.body.append(parent);
  const root = createRoot(parent);
  act(() =>
    root.render(
      <KgxUiProvider>
        <SegmentedControl
          value="a"
          items={['a', 'b'].map((value) => ({ value, label: value }))}
          onChange={() => undefined}
          onDelete={() => undefined}
          deleteLabel="Close"
        />
      </KgxUiProvider>,
    ),
  );
  const choice = parent.querySelector<HTMLElement>('[data-kgx-kind="segmented-option"]');
  const button = parent.querySelector<HTMLElement>('[aria-label="Close"]');
  if (!choice || !button) throw new Error('The choices are missing.');
  const send = (type: string, clientX: number) =>
    act(() => {
      const event = { bubbles: true, button: 0, pointerId: 1, clientX, clientY: 5 };
      choice.dispatchEvent(new PointerEvent(type, event));
    });
  const shown = () => button.closest<HTMLElement>('[style*="pointer-events"]')?.style.pointerEvents;

  act(() => void choice.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
  expect(shown()).toBe('auto');
  send('pointerdown', 10);
  send('pointermove', 40);
  expect(shown()).toBe('none');
  send('pointerup', 40);
  expect(shown()).toBe('auto');
  act(() => root.unmount());
  parent.remove();
});
