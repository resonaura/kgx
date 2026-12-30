/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MountedElement } from '@kgx/react';
import { describe, expect, it } from 'vitest';
import { ariaOf } from '../src/access/aria.js';
import { sentValues } from '../src/access/moving.js';
import { nodeOf } from '../src/access/tree.js';

let last = 0;
const el = (
  type: string,
  props: Readonly<Record<string, unknown>>,
  ...children: readonly (MountedElement | string)[]
): MountedElement => {
  last += 1;
  return {
    id: last,
    type,
    props,
    bounds: { x: 0, y: 0, width: 10, height: 10 },
    children: children.map((child) =>
      typeof child === 'string'
        ? { id: (last += 1), type: 'text', props: {}, text: child, children: [] }
        : child,
    ),
  };
};

describe('what the engine painted, for a screen reader', () => {
  it('joins the words of a text, and says what a button is', () => {
    const tree = nodeOf(
      el(
        'div',
        {},
        el('text', {}, 'Two', 'lamps'),
        el('button', {
          role: 'checkbox',
          'aria-label': 'Lamp',
          'aria-checked': false,
          onClick: () => 0,
        }),
      ),
    );
    expect(tree?.children).toMatchObject([
      { text: 'Two lamps', children: [] },
      { role: 'checkbox', label: 'Lamp', states: { checked: false }, presses: true },
    ]);
  });

  it('leaves out what is hidden or empty, and never tells a password', () => {
    expect(nodeOf(el('div', { 'aria-hidden': true }, 'Secret'))).toBeNull();
    expect(nodeOf(el('div', { style: { opacity: 0 } }, 'Clear'))).toBeNull();
    expect(nodeOf(el('div', {}))).toBeNull();
    const field = nodeOf(
      el('input', { inputType: 'password', value: '1234', placeholder: 'Code' }),
    );
    expect(field).toMatchObject({ role: 'textbox', label: 'Code', states: { secret: true } });
    expect(field?.value).toBeUndefined();
  });

  it('goes by where a thing moves to, not by where it began', () => {
    const moved = (motion: unknown, opacity: number) =>
      nodeOf(el('div', { style: { opacity }, motion }, 'Window'));
    expect(moved({ animate: { opacity: 1 } }, 0)).not.toBeNull();
    expect(moved({ animate: { opacity: [0, 0.5, 1] } }, 0)).not.toBeNull();
    expect(moved({ animate: { opacity: 0 } }, 1)).toBeNull();
    expect(moved({ isExit: true, animate: {} }, 1)).toBeNull();
    expect(moved({ animate: { x: 4 } }, 0)).toBeNull();
  });

  it('knows whether a layer that moves by itself can be seen', () => {
    const layer = { opacity: 0, motionBind: [{ sourceId: 'l:opacity', property: 'opacity' }] };
    const read = () => nodeOf(el('div', { style: layer }, 'Window'));
    expect(read()).toBeNull();
    sentValues.set('l:opacity', 1);
    expect(read()).not.toBeNull();
    sentValues.set('l:opacity', 0);
    expect(read()).toBeNull();
    sentValues.delete('l:opacity');
  });

  it('tells the engine only what is known', () => {
    expect(ariaOf({ ariaChecked: false, ariaModal: true })).toEqual({
      'aria-checked': false,
      'aria-modal': true,
    });
    expect(ariaOf({})).toEqual({});
  });
});
