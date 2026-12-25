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
import { createStudioRouter } from '../src/routes.js';
import { Studio } from '../src/studio.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mountStudio(initialLocation?: string): {
  readonly container: HTMLDivElement;
  unmount: () => void;
} {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root: Root;
  act(() => {
    root = createRoot(container);
    const router = initialLocation ? createStudioRouter({ initialLocation }) : undefined;
    root.render(React.createElement(Studio, { router }));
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

describe('Studio settings', () => {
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

  it('updates track and live thumb geometry from the size picker without resizing the inspector', () => {
    const mounted = mountStudio('/component/selection/Settings');
    try {
      const find = (id: string) => mounted.container.querySelector<HTMLElement>('#' + id);
      const size = () =>
        mounted.container.querySelector('button[aria-label="Default control size"]');
      const thumb = find('minimize-windows-thumb');
      expect(size()?.getAttribute('title')).toBe('Auto');
      expect(thumb?.style.width).toBe('21px');
      for (const [option, width, height] of [
        ['md', 53, 22],
        ['lg', 62, 26],
        ['sm', 36, 16],
        ['Auto', 36, 16],
      ] as const) {
        chooseOption('Default control size', option);
        expect(size()?.getAttribute('title')).toBe(option);
        expect(size()?.querySelector('[data-kgx-kind="picker-indicator"]')).toBeTruthy();
        expect(find('minimize-windows')?.style.width).toBe(width + 'px');
        expect(find('minimize-windows-thumb')).toBe(thumb);
        const thumbHeight = parseFloat(thumb?.style.height ?? '');
        expect(thumbHeight).toBeCloseTo(height === 16 ? 13 : ((height * 92) / 67) * 0.65, 1);
        expect(parseFloat(thumb?.style.width ?? '')).toBeCloseTo(
          width === 36 ? 21 : ((height * 146) / 67) * 0.65,
          1,
        );
      }
    } finally {
      mounted.unmount();
    }
  });

  it('exposes caret style, animation and tuning controls wired to the preview', () => {
    const mounted = mountStudio();
    try {
      const settings = mounted.container.querySelector('[aria-label="Studio settings"]');
      expect(settings).not.toBeNull();
      expect(settings?.textContent).toContain('Caret');
      expect(settings?.textContent).toContain('Caret motion');
      expect(settings?.textContent).toContain('Width');
      expect(settings?.textContent).toContain('Plain');
      expect(settings?.querySelector('input[aria-label="Caret glow"]')).toBeNull();
      expect(settings?.textContent).not.toContain('Cycle');

      const styleTrigger = settings?.querySelector('button[aria-label="Caret style"]');
      const motionTrigger = settings?.querySelector('button[aria-label="Caret animation"]');
      const widthInput = settings?.querySelector(
        'input[type="range"][aria-label="Caret width"]',
      ) as HTMLInputElement | null;
      expect(styleTrigger?.getAttribute('title')).toBe('Plain');
      chooseOption('Caret style', 'Glow');
      expect(settings?.textContent).toContain('Glow');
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
      // Mizu draws every caret with its accent; the basic theme draws a plain one like the text.
      const styles = document.documentElement.style;
      expect(previewInput?.style.caretColor).toBe(styles.getPropertyValue('--kgx-accent'));
      chooseOption('Theme', 'Base');
      expect(previewInput?.style.caretColor).not.toBe(styles.getPropertyValue('--kgx-accent'));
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
