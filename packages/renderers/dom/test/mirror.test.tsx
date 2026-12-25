/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { MIRROR_NAME, PageMirror } from '../src/mirror.js';

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));
let mirror: PageMirror | undefined;

function pair(html: string): { source: HTMLElement; target: HTMLElement } {
  const source = document.createElement('div');
  source.setAttribute(MIRROR_NAME, 'one');
  source.innerHTML = html;
  const target = document.createElement('div');
  document.body.replaceChildren(source, target);
  mirror = new PageMirror(source, target);
  return { source, target };
}
const inside = (root: Element, selector: string): Element => {
  const found = root.querySelector(selector);
  if (!found) throw new Error(`there is no ${selector}`);
  return found;
};

afterEach(() => mirror?.close());

describe('a mirror on a page', () => {
  it('shows what the source has, without its names', () => {
    const { target } = pair('<p id="a" class="b">text</p>');
    expect(inside(target, 'p').textContent).toBe('text');
    expect(inside(target, 'p').className).toBe('b');
    expect(target.querySelector('[id]')).toBeNull();
    expect(target.querySelector(`[${MIRROR_NAME}]`)).toBeNull();
  });

  it('changes only what has changed', async () => {
    const { source, target } = pair('<p>one</p><b>still</b>');
    const [paragraph, still] = [inside(target, 'p'), inside(target, 'b')];
    inside(source, 'p').setAttribute('style', 'color: red');
    const [text] = inside(source, 'p').childNodes;
    if (text) text.nodeValue = 'two';
    await settle();
    expect(inside(target, 'p')).toBe(paragraph);
    expect(paragraph.getAttribute('style')).toContain('red');
    expect(paragraph.textContent).toBe('two');
    expect(inside(target, 'b')).toBe(still);
  });

  it('follows what comes, goes and changes its place', async () => {
    const { source, target } = pair('<i>1</i><i>2</i><i>3</i>');
    const second = target.querySelectorAll('i')[1];
    source.querySelector('i')?.remove();
    const added = document.createElement('u');
    added.textContent = 'new';
    source.prepend(added);
    source.append(inside(source, 'i'));
    await settle();
    expect(target.textContent).toBe('new32');
    expect(target.querySelectorAll('i')[1]).toBe(second);
  });

  it('is empty after it was closed and follows no more', async () => {
    const { source, target } = pair('<p>one</p>');
    mirror?.close();
    source.append('two');
    await settle();
    expect(target.childNodes).toHaveLength(0);
  });
});
