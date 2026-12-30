/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom

import type { AccessNode } from '@kgx/host';
import { beforeEach, describe, expect, it } from 'vitest';
import { DomAccess } from '../../src/access/tree.js';

const all = (node: AccessNode | null): AccessNode[] =>
  node ? [node, ...node.children.flatMap(all)] : [];

describe('a page for a screen reader', () => {
  let page: DomAccess;
  const find = (label: string) => all(page.read()).find((one) => one.label === label);

  beforeEach(() => {
    document.body.innerHTML = `
      <h2>Rooms</h2>
      <p>Two <b>lamps</b> are on.</p>
      <button aria-label="Lamp" aria-pressed="false"></button>
      <button aria-label="Fan" aria-hidden="true"></button>
      <div inert><button aria-label="Asleep"></button></div>
      <label for="name">Name</label><input id="name" value="Kitchen" />
      <input type="password" aria-label="Code" value="1234" />
      <input type="range" aria-label="Warmth" min="0" max="10" value="4" />
      <div aria-live="polite" aria-label="News"></div>`;
    page = new DomAccess(document);
  });

  it('reads roles, states and values', () => {
    const nodes = all(page.read());
    expect(nodes.find(({ role }) => role === 'heading')).toMatchObject({ text: 'Rooms', level: 2 });
    expect(nodes.map(({ text }) => text)).toEqual(
      expect.arrayContaining(['Two', 'lamps', 'are on.']),
    );
    expect(find('Lamp')).toMatchObject({ role: 'button', states: { pressed: false } });
    expect(find('Name')).toMatchObject({ role: 'textbox', value: 'Kitchen', mark: 'name' });
    expect(find('News')).toMatchObject({ live: 'polite' });
  });

  it('leaves out what is hidden, and never tells a password', () => {
    expect(find('Fan')).toBeUndefined();
    expect(find('Asleep')).toBeUndefined();
    expect(find('Code')?.value).toBeUndefined();
    expect(find('Code')?.states.secret).toBe(true);
  });

  it('presses, moves and focuses what it named', () => {
    let pressed = 0;
    document.querySelector('[aria-label=Lamp]')?.addEventListener('click', () => (pressed += 1));
    const lamp = find('Lamp')?.id ?? '';
    expect(page.press(lamp)).toBe(true);
    expect(pressed).toBe(1);
    expect(find('Lamp')?.id).toBe(lamp);
    page.focus(lamp);
    expect(page.focused()).toBe(lamp);
    const warmth = find('Warmth')?.id ?? '';
    expect(page.adjust(warmth, 1)).toBe(true);
    expect(find('Warmth')?.value).toBe('5');
    expect(page.press('e999')).toBe(false);
  });
});
