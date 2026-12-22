// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { KgxUiProvider, Select } from '../../src/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

type Mode = 'heat' | 'cool';
const items = [
  { value: 'heat', label: 'Heat' },
  { value: 'cool', label: 'Cool' },
] as const satisfies readonly { value: Mode; label: string }[];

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

function show(node: React.ReactNode) {
  act(() => root.render(<KgxUiProvider>{node}</KgxUiProvider>));
}
function option(label: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((node) =>
    node.textContent?.includes(label),
  );
  if (!found) throw new Error(`No option ${label}`);
  return found;
}

describe('Select', () => {
  it('gives one value of the item type when one can be chosen', () => {
    const onChange = vi.fn<(value: Mode) => void>();
    show(<Select<Mode> open items={items} value="heat" onChange={onChange} />);
    act(() => option('Cool').click());
    expect(onChange).toHaveBeenCalledWith('cool');
    // Also accepts a state setter as it is, without a cast.
    const [, setMode] = [null, (value: Mode) => void value] as const;
    expectTypeOf(<Select<Mode> items={items} onChange={setMode} />).toExtend<React.ReactElement>();
  });

  it('gives every chosen value when several can be', () => {
    const onChange = vi.fn();
    show(<Select<Mode> open multiple items={items} values={['heat']} onChange={onChange} />);
    act(() => option('Cool').click());
    expect(onChange).toHaveBeenCalledWith(['heat', 'cool']);
  });
});
