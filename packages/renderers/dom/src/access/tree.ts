/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { AccessBox, AccessNode, AccessTree } from '@kgx/host';
import { labelOf, levelOf, roleOf, statesOf, valueOf } from './roles.js';

const SKIPPED = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'SVG', 'IFRAME', 'OPTION']);
const PRESSED = 'a[href],button,input,select,textarea,summary,[role="button"],[role="tab"]';
/** What is left between a thing and the edge that it was scrolled to. */
const ROOM = 12;
const NONE: readonly AccessNode[] = [];

function boxOf(what: Element | Range): AccessBox | undefined {
  const { x, y, width, height } = what.getBoundingClientRect();
  return width > 0 && height > 0 ? { x, y, width, height } : undefined;
}

/** Not drawn, or not for anybody to use now. */
function gone(element: HTMLElement): boolean {
  return (
    element.hidden !== false ||
    element.inert ||
    element.getAttribute('aria-hidden') === 'true' ||
    element.style.display === 'none'
  );
}

const seen = (element: Element): boolean =>
  typeof element.checkVisibility !== 'function' ||
  element.checkVisibility({ opacityProperty: true, visibilityProperty: true });

/** Reads a page. The names it gives to elements stay with them. */
export class DomAccess implements AccessTree {
  private readonly ids = new WeakMap<Element, string>();
  private readonly elements = new Map<string, WeakRef<HTMLElement>>();
  private last = 0;

  constructor(private readonly page: Document) {}

  readonly read = (): AccessNode | null => {
    for (const [id, element] of this.elements) {
      if (!element.deref()?.isConnected) this.elements.delete(id);
    }
    return this.node(this.page.body);
  };

  readonly focused = (): string | null => {
    const { activeElement: element } = this.page;
    return element instanceof HTMLElement && element !== this.page.body ? this.idOf(element) : null;
  };

  readonly focus = (id: string): void => this.element(id)?.focus({ preventScroll: true });

  readonly press = (id: string): boolean => {
    const element = this.element(id);
    if (!element) return false;
    if (element.matches('input:not([type=checkbox],[type=radio]),textarea')) element.focus();
    element.click();
    return true;
  };

  readonly adjust = (id: string, by: 1 | -1): boolean => {
    const element = this.element(id);
    if (!element) return false;
    if (element instanceof HTMLInputElement && element.type === 'range') {
      const read = (text: string, or: number): number => (text === '' ? or : Number(text));
      const [least, most] = [read(element.min, 0), read(element.max, 100)];
      // A slider without steps goes by a hundredth of its way.
      const step = Number(element.step) || (element.step === 'any' ? (most - least) / 100 : 1);
      const next = Math.min(most, Math.max(least, Number(element.value) + by * step));
      if (next === Number(element.value)) return true;
      // React hears of a value only where it was set behind its back.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
        element,
        String(Math.round(next * 1e6) / 1e6),
      );
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    const key = by > 0 ? 'ArrowRight' : 'ArrowLeft';
    return !element.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
  };

  /** Only what is made to scroll does: `scrollIntoView` would also move what merely hides its edges. */
  readonly reveal = (id: string): void => {
    const element = this.element(id);
    for (let around = element?.parentElement; element && around; around = around.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(around);
      const [mine, view] = [element.getBoundingClientRect(), around.getBoundingClientRect()];
      if (/auto|scroll/.test(overflowY)) {
        if (mine.top < view.top) around.scrollTop -= view.top - mine.top + ROOM;
        else if (mine.bottom > view.bottom) around.scrollTop += mine.bottom - view.bottom + ROOM;
      }
      if (/auto|scroll/.test(overflowX)) {
        if (mine.left < view.left) around.scrollLeft -= view.left - mine.left + ROOM;
        else if (mine.right > view.right) around.scrollLeft += mine.right - view.right + ROOM;
      }
    }
  };

  readonly pointer = (moved: (x: number, y: number) => void): (() => void) => {
    const tell = ({ clientX, clientY }: PointerEvent): void => moved(clientX, clientY);
    this.page.addEventListener('pointermove', tell, true);
    return () => this.page.removeEventListener('pointermove', tell, true);
  };

  private element(id: string): HTMLElement | undefined {
    return this.elements.get(id)?.deref();
  }

  private idOf(element: HTMLElement): string {
    const known = this.ids.get(element);
    if (known !== undefined) {
      if (!this.elements.has(known)) this.elements.set(known, new WeakRef(element));
      return known;
    }
    this.last += 1;
    const id = `e${this.last}`;
    this.ids.set(element, id);
    this.elements.set(id, new WeakRef(element));
    return id;
  }

  private node(element: HTMLElement): AccessNode | null {
    if (SKIPPED.has(element.tagName.toUpperCase()) || gone(element)) return null;
    const role = roleOf(element);
    const label = labelOf(element);
    const id = this.idOf(element);
    const { text, children } = this.inside(element, id);
    const says = role !== undefined || label !== undefined || text !== undefined;
    if (!says && children.length === 0) return null;
    // Asking costs something, and what is around others that are seen is seen itself.
    if (says && children.length === 0 && !seen(element)) return null;
    const value = valueOf(element);
    const level = levelOf(element);
    const live = element.getAttribute('aria-live') ?? (role === 'alert' ? 'assertive' : null);
    const box = boxOf(element);
    return {
      id,
      ...(element.id ? { mark: element.id } : {}),
      ...(role === undefined ? {} : { role }),
      ...(label === undefined ? {} : { label }),
      ...(text === undefined ? {} : { text }),
      ...(value === undefined ? {} : { value }),
      states: statesOf(element),
      ...(level === undefined ? {} : { level }),
      ...(live === 'polite' || live === 'assertive' ? { live } : {}),
      ...(element.matches(PRESSED) ? { presses: true } : {}),
      ...(element.tabIndex >= 0 ? { focuses: true } : {}),
      ...(box ? { box } : {}),
      children,
    };
  }

  /** Text beside elements becomes a node of its own, in its place among them. */
  private inside(
    element: HTMLElement,
    id: string,
  ): { readonly text?: string; readonly children: readonly AccessNode[] } {
    if (/^(?:INPUT|TEXTAREA|SELECT|CANVAS|VIDEO)$/.test(element.tagName)) return { children: NONE };
    const children: AccessNode[] = [];
    const words: Text[] = [];
    for (const child of element.childNodes) {
      if (child instanceof HTMLElement) {
        const node = this.node(child);
        if (node) children.push(node);
      } else if (child instanceof Text && child.data.trim() !== '') {
        words.push(child);
        const range = this.page.createRange();
        range.selectNodeContents(child);
        const box = typeof range.getBoundingClientRect === 'function' ? boxOf(range) : undefined;
        children.push({
          id: `${id}:${words.length}`,
          text: child.data.trim(),
          states: {},
          ...(box ? { box } : {}),
          children: NONE,
        });
      }
    }
    if (words.length > 0 && words.length === children.length) {
      return {
        text: words
          .map(({ data }) => data)
          .join('')
          .trim(),
        children: NONE,
      };
    }
    return { children };
  }
}

/** What is on the page. */
export function useDomAccess(): AccessTree {
  return React.useMemo(() => new DomAccess(document), []);
}
