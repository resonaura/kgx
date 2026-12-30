/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from 'vitest';
import { createFakeCompositor } from '@kgx/spaces/fake';
import { bindKeyboard } from '../../src/mocks/keyboard.js';

afterEach(() => document.body.replaceChildren());

function setup() {
  const [root, other] = [document.createElement('div'), document.createElement('input')];
  const inner = document.createElement('button');
  root.append(inner);
  document.body.append(root, other);
  const heard: string[] = [];
  const compositor = {
    ...createFakeCompositor({ width: 800, height: 600 }),
    press: (stroke: string) => {
      heard.push(stroke);
      return true;
    },
  };
  const end = bindKeyboard(root, compositor);
  const press = (on: Element): void => {
    on.dispatchEvent(new KeyboardEvent('keydown', { key: 'F5', altKey: true, bubbles: true }));
  };
  return { inner, other, heard, press, end };
}

describe('keys that nothing in the page has', () => {
  it('go to the shell while the person was there last', () => {
    const { inner, other, heard, press, end } = setup();
    inner.focus();
    press(inner);
    expect(heard).toEqual(['alt-f5']);
    inner.blur();
    press(document.body);
    expect(heard, 'what had the keyboard is gone').toHaveLength(2);
    other.focus();
    press(other);
    other.blur();
    press(document.body);
    expect(heard, 'the person was somewhere else').toHaveLength(2);
    inner.focus();
    end();
    press(inner);
    press(document.body);
    expect(heard).toHaveLength(2);
  });
});
