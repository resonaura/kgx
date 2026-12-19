/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Studio } from '../src/studio.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mountStudio(): { readonly container: HTMLDivElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root: Root;
  act(() => {
    root = createRoot(container);
    root.render(React.createElement(Studio));
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function click(element: Element | null | undefined): void {
  expect(element).toBeTruthy();
  act(() => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function chooseOption(label: string, optionText: string): void {
  click(document.querySelector(`button[aria-label="${label}"]`));
  const option = Array.from(document.querySelectorAll('[role="option"]')).find(
    (el) => el.textContent?.trim() === optionText,
  );
  click(option);
}

function setRange(input: HTMLInputElement | null, value: string): void {
  expect(input).toBeTruthy();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input?.dispatchEvent(new Event('input', { bubbles: true }));
    input?.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

describe('Studio caret controls', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    document.documentElement.removeAttribute('style');
  });

  afterEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    document.documentElement.removeAttribute('style');
  });

  it('exposes caret style, animation and tuning controls wired to the preview', () => {
    const mounted = mountStudio();
    try {
      const settings = mounted.container.querySelector('[aria-label="Studio settings"]');
      expect(settings).not.toBeNull();
      expect(settings?.textContent).toContain('Caret');
      expect(settings?.textContent).toContain('Caret motion');
      expect(settings?.textContent).toContain('Width');
      expect(settings?.textContent).toContain('Glow');
      expect(settings?.textContent).not.toContain('Cycle');

      const styleTrigger = settings?.querySelector('button[aria-label="Caret style"]');
      const motionTrigger = settings?.querySelector('button[aria-label="Caret animation"]');
      const widthInput = settings?.querySelector(
        'input[type="range"][aria-label="Caret width"]',
      ) as HTMLInputElement | null;
      const glowInput = settings?.querySelector(
        'input[type="range"][aria-label="Caret glow"]',
      ) as HTMLInputElement | null;
      expect(styleTrigger?.getAttribute('title')).toBe('Glow');
      expect(motionTrigger?.getAttribute('title')).toBe('Pulse');
      expect(widthInput?.min).toBe('1');
      expect(widthInput?.max).toBe('6');
      expect(widthInput?.step).toBe('0.5');
      expect(widthInput?.value).toBe('2');
      expect(glowInput?.min).toBe('0');
      expect(glowInput?.max).toBe('1.5');
      expect(glowInput?.step).toBe('0.05');
      expect(glowInput?.value).toBe('0.55');
      expect(settings?.querySelector('input[aria-label="Caret cycle"]')).toBeNull();

      const previewInput = mounted.container.querySelector(
        'input[placeholder="Filter components..."]',
      ) as HTMLInputElement | null;
      expect(previewInput).not.toBeNull();
      const initialCaret = previewInput?.style.caretColor;
      expect(initialCaret?.length).toBeGreaterThan(0);
      const root = document.documentElement.style;
      const initialRootCaret = root.getPropertyValue('--kgx-caret-color');
      expect(initialRootCaret.length).toBeGreaterThan(0);
      expect(root.getPropertyValue('--kgx-selection-color').length).toBeGreaterThan(0);
      expect(previewInput?.style.getPropertyValue('--kgx-selection-color').length).toBeGreaterThan(
        0,
      );

      chooseOption('Caret style', 'Prismatic');
      const prismaticTrigger = settings?.querySelector('button[aria-label="Caret style"]');
      expect(prismaticTrigger?.getAttribute('title')).toBe('Prismatic');
      const cycleInput = settings?.querySelector(
        'input[type="range"][aria-label="Caret cycle"]',
      ) as HTMLInputElement | null;
      expect(cycleInput).not.toBeNull();
      expect(cycleInput?.min).toBe('800');
      expect(cycleInput?.max).toBe('6000');
      expect(cycleInput?.step).toBe('100');
      expect(cycleInput?.value).toBe('2400');
      expect(settings?.querySelector('input[aria-label="Caret glow"]')).not.toBeNull();
      const prismaticCaret = previewInput?.style.caretColor;
      expect(prismaticCaret?.length).toBeGreaterThan(0);
      expect(prismaticCaret).not.toBe(initialCaret);
      expect(root.getPropertyValue('--kgx-caret-color')).not.toBe(initialRootCaret);

      chooseOption('Caret animation', 'Blink');
      const blinkTrigger = settings?.querySelector('button[aria-label="Caret animation"]');
      expect(blinkTrigger?.getAttribute('title')).toBe('Blink');

      setRange(
        settings?.querySelector(
          'input[type="range"][aria-label="Caret width"]',
        ) as HTMLInputElement,
        '4',
      );
      expect(settings?.textContent).toContain('4px');
      setRange(
        settings?.querySelector('input[type="range"][aria-label="Caret glow"]') as HTMLInputElement,
        '0.8',
      );
      expect(settings?.textContent).toContain('0.80');
      setRange(
        settings?.querySelector(
          'input[type="range"][aria-label="Caret cycle"]',
        ) as HTMLInputElement,
        '1200',
      );
      expect(settings?.textContent).toContain('1200ms');

      chooseOption('Caret style', 'Plain');
      const plainTrigger = settings?.querySelector('button[aria-label="Caret style"]');
      expect(plainTrigger?.getAttribute('title')).toBe('Plain');
      expect(settings?.querySelector('input[aria-label="Caret glow"]')).toBeNull();
      expect(settings?.querySelector('input[aria-label="Caret cycle"]')).toBeNull();
      expect(previewInput?.style.caretColor).toBe(initialCaret);
      expect(root.getPropertyValue('--kgx-caret-color')).toBe(initialRootCaret);
    } finally {
      mounted.unmount();
    }
  });
});
