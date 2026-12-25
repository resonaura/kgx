/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

// @vitest-environment happy-dom

import { resolveCaretCssColor, resolveSelectionCssColor, type RenderContext } from '@kgx/host';
import { Theme, colorToken, createDefaultShaderRegistry, rgba, type ColorValue } from '@kgx/ir';
import * as React from 'react';
import { act } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { resolveDomCaretAppearance } from '../src/dom-caret-style.js';
import { DomTextCaret } from '../src/dom-caret-bar.js';
import { DomRangeInput, DomTextArea, DomTextInput } from '../src/dom-inputs.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const theme = Theme.default.forAppearance('dark');

function context(extra: Partial<RenderContext> = {}): RenderContext {
  return {
    theme,
    viewport: {
      width: 1440,
      height: 900,
      dpr: 2,
      reducedMotion: false,
      reducedTransparency: false,
      highContrast: false,
    },
    shaderRegistry: createDefaultShaderRegistry(),
    ...extra,
  };
}

function mount(node: React.ReactElement) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  return {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function selectionOf(selection: ColorValue | string | undefined): string {
  return resolveSelectionCssColor(selection, theme, true);
}

describe('DOM input adaptive caret and selection styles', () => {
  it('paints caret and selection from the render context on text inputs', () => {
    const caret = { variant: 'prismatic' as const, color: '#123456' as const };
    const selection = rgba(10, 20, 30, 0.4);
    const mounted = mount(
      <DomTextInput
        props={{ value: 'hello', placeholder: 'Type' }}
        context={context({ caret, selectionColor: selection })}
      />,
    );
    try {
      const input = mounted.container.querySelector('input') as HTMLInputElement | null;
      expect(input).not.toBeNull();
      expect(input!.style.caretColor).toBe('#123456');
      expect(input!.style.getPropertyValue('--kgx-selection-color')).toBe(selectionOf(selection));
    } finally {
      mounted.unmount();
    }
  });

  it('paints the same adaptive styles on textareas and uses defaults without overrides', () => {
    const mounted = mount(<DomTextArea props={{ value: 'notes', rows: 3 }} context={context()} />);
    try {
      const textarea = mounted.container.querySelector('textarea') as HTMLTextAreaElement | null;
      expect(textarea).not.toBeNull();
      expect(textarea!.style.caretColor).toBe(resolveCaretCssColor(undefined, theme, true));
      expect(textarea!.style.getPropertyValue('--kgx-selection-color')).toBe(
        selectionOf(undefined),
      );
    } finally {
      mounted.unmount();
    }
  });

  it('uses explicit caret colour strings and respects the prismatic accent fallback', () => {
    const first = mount(
      <DomTextInput
        props={{ value: 'a' }}
        context={context({ caret: { variant: 'prismatic' } })}
      />,
    );
    try {
      const input = first.container.querySelector('input') as HTMLInputElement | null;
      expect(input!.style.caretColor).toBe(
        resolveCaretCssColor({ variant: 'prismatic' }, theme, true),
      );
    } finally {
      first.unmount();
    }

    const second = mount(
      <DomTextInput
        props={{ value: 'b' }}
        context={context({
          caret: { color: ' #22c55e ' },
          selectionColor: colorToken('accent', 0.5),
        })}
      />,
    );
    try {
      const input = second.container.querySelector('input') as HTMLInputElement | null;
      expect(input!.style.caretColor).toBe('#22c55e');
      expect(input!.style.getPropertyValue('--kgx-selection-color')).toBe(
        selectionOf(colorToken('accent', 0.5)),
      );
    } finally {
      second.unmount();
    }
  });
});

describe('DOM caret overlay while a person writes', () => {
  it('renders nothing before React has heard of the letter', () => {
    const rendered = vi.fn();
    const mounted = mount(
      <React.Profiler id="field" onRender={rendered}>
        <DomTextInput props={{ value: '' }} context={context()} />
      </React.Profiler>,
    );
    try {
      const input = mounted.container.querySelector('input');
      if (!input) throw new Error('There is no field.');
      act(() => input.focus());
      rendered.mockClear();
      const seen: number[] = [];
      // A browser runs what was put off between two listeners, and React listens further out.
      input.addEventListener('input', () => {
        flushSync(() => undefined);
        seen.push(rendered.mock.calls.length);
      });
      const event = new Event('input', { bubbles: true });
      // By it React sees that this is urgent.
      Object.defineProperty(window, 'event', { configurable: true, value: event });
      input.dispatchEvent(event);
      expect(seen).toEqual([0]);
    } finally {
      Reflect.deleteProperty(window, 'event');
      mounted.unmount();
    }
  });
});

function fixRect(element: HTMLElement, left: number, top: number, width: number, height: number) {
  const rect = new DOMRect(left, top, width, height);
  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: () => rect,
  });
}

describe('DOM caret overlay appearance', () => {
  it('resolves the default plain/pulse caret and prismatic gradients', () => {
    const plain = resolveDomCaretAppearance(context());
    expect(plain.variant).toBe('plain');
    expect(plain.animation).toBe('pulse');
    expect(plain.boxShadow).toBe('none');
    expect(plain.minOpacity).toBe(0);
    const glow = resolveDomCaretAppearance(context({ caret: { variant: 'glow' } }));
    expect(glow.variant).toBe('glow');
    expect(glow.animation).toBe('pulse');
    expect(glow.width).toBe(2);
    expect(glow.radius).toBe(1);
    expect(glow.background).toBe(resolveCaretCssColor(undefined, theme, true));
    expect(glow.boxShadow).toContain('0 0 0 6px rgba(');

    const prismatic = resolveDomCaretAppearance(
      context({
        caret: {
          variant: 'prismatic',
          saturation: 1,
          lightness: 0.5,
          hueStart: 10,
          hueSpan: 100,
          angle: 90,
          glowRadius: 6,
          glowIntensity: 0.5,
        },
      }),
    );
    expect(prismatic.prismaticGradient).toBe(
      'linear-gradient(90deg, oklch(0.5 0.3 10) 0%, oklch(0.45 0.3 110) 100%)',
    );
    expect(prismatic.background).toBe(resolveCaretCssColor(undefined, theme, true));
    expect(prismatic.boxShadow).toBe('none');
    expect(prismatic.glowRadius).toBe(6);
    expect(prismatic.glowIntensity).toBe(0.5);
  });

  it('honors explicit colours, glow tuning, widths and plain mode', () => {
    const glowing = resolveDomCaretAppearance(
      context({
        caret: {
          variant: 'glow',
          color: '#22c55e',
          glowColor: '#ff0000',
          glowRadius: 10,
          glowIntensity: 0.5,
          width: 4,
          radius: 1.25,
        },
      }),
    );
    expect(glowing.background).toBe('#22c55e');
    expect(glowing.radius).toBe(1.25);
    expect(glowing.boxShadow).toContain('0 0 0 10px color-mix(in srgb, #ff0000 3%, transparent)');

    const plain = resolveDomCaretAppearance(
      context({ caret: { variant: 'plain', color: '#123456', width: 5 } }),
    );
    expect(plain.background).toBe('#123456');
    expect(plain.radius).toBe(2.5);
    expect(plain.boxShadow).toBe('none');
  });

  it('mounts the overlay on focus, hides it for selections and restores the browser caret', () => {
    const mounted = mount(
      <DomTextInput
        props={{ value: 'hello' }}
        context={context({
          caret: {
            variant: 'prismatic',
            animation: 'blink',
            width: 4,
            radius: 1,
            fit: 'line',
            cycleMs: 1200,
          },
        })}
      />,
    );
    const originalAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
    const animated: Element[] = [];
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      value(this: HTMLElement) {
        animated.push(this);
        return { finished: Promise.resolve(), cancel() {} };
      },
    });
    try {
      const input = mounted.container.querySelector<HTMLInputElement>('input');
      expect(input).not.toBeNull();
      if (!input) return;
      fixRect(input, 20, 30, 240, 32);
      expect(document.querySelector('[data-kgx-caret]')).toBeNull();

      act(() => {
        input.focus();
        input.dispatchEvent(new FocusEvent('focus'));
      });
      const overlay = document.querySelector<HTMLElement>('[data-kgx-caret]');
      expect(overlay).not.toBeNull();
      expect(overlay?.dataset.kgxCaret).toBe('prismatic');
      expect(overlay?.dataset.kgxCaretAnimation).toBe('blink');
      expect(overlay?.style.width).toBe('4px');
      expect(overlay?.style.borderRadius).toBe('1px');
      expect(overlay?.style.left).toBe('20px');
      const halo = overlay?.querySelector<HTMLElement>('[data-kgx-caret-halo]');
      const core = overlay?.querySelector<HTMLElement>('[data-kgx-caret-core]');
      expect(halo).not.toBeNull();
      expect(halo?.children).toHaveLength(2);
      expect(core).not.toBeNull();
      expect(core?.style.background).toBe(overlay?.style.background);
      expect(animated).toContain(overlay);
      expect(animated).toContain(halo);
      expect(animated).not.toContain(core);
      expect(input.hasAttribute('data-kgx-caret-hidden')).toBe(true);

      act(() => {
        input.setSelectionRange(1, 3);
        input.dispatchEvent(new Event('select', { bubbles: true }));
      });
      expect(document.querySelector('[data-kgx-caret]')).toBeNull();
      expect(input.hasAttribute('data-kgx-caret-hidden')).toBe(false);

      act(() => {
        input.setSelectionRange(2, 2);
        input.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
      });
      expect(document.querySelector('[data-kgx-caret]')).not.toBeNull();
      expect(input.hasAttribute('data-kgx-caret-hidden')).toBe(true);

      act(() => {
        input.blur();
        input.dispatchEvent(new FocusEvent('blur'));
      });
      expect(document.querySelector('[data-kgx-caret]')).toBeNull();
      expect(input.hasAttribute('data-kgx-caret-hidden')).toBe(false);
    } finally {
      mounted.unmount();
      if (originalAnimate) {
        Object.defineProperty(HTMLElement.prototype, 'animate', originalAnimate);
      } else {
        Reflect.deleteProperty(HTMLElement.prototype, 'animate');
      }
    }
  });

  it('grows with the letters it stands beside, in a field and in a text of its own', () => {
    const bar = (fontSize: number): HTMLElement | null => {
      const mounted = mount(
        <DomTextCaret
          props={{ fontSize, lineHeight: 60 }}
          context={context({ caret: { width: 2, animation: 'steady' } })}
        />,
      );
      const found = mounted.container.querySelector<HTMLElement>('[data-kgx-caret]');
      mounted.unmount();
      return found;
    };
    expect(bar(14)?.style.width).toBe('2px');
    expect(bar(28)?.style.width).toBe('4px');
    expect(bar(14)?.style.height).toBe('17.5px');
    expect(bar(28)?.style.height).toBe('35px');
  });

  it('paints the overlay for focused textareas too', () => {
    const mounted = mount(
      <DomTextArea
        props={{ value: 'notes', rows: 4 }}
        context={context({
          caret: { variant: 'glow', animation: 'steady', width: 3, fit: 'line' },
        })}
      />,
    );
    try {
      const textarea = mounted.container.querySelector<HTMLTextAreaElement>('textarea');
      expect(textarea).not.toBeNull();
      if (!textarea) return;
      fixRect(textarea, 30, 40, 220, 90);
      act(() => {
        textarea.focus();
        textarea.dispatchEvent(new FocusEvent('focus'));
      });
      const overlay = document.querySelector<HTMLElement>('[data-kgx-caret]');
      expect(overlay).not.toBeNull();
      expect(overlay?.dataset.kgxCaret).toBe('glow');
      expect(overlay?.dataset.kgxCaretAnimation).toBe('steady');
      expect(overlay?.style.width).toBe('3px');
      expect(overlay?.style.boxShadow).not.toBe('none');
      expect(textarea.hasAttribute('data-kgx-caret-hidden')).toBe(true);
    } finally {
      mounted.unmount();
    }
  });

  it('leaves the caret to an editor that draws its text itself', () => {
    const mounted = mount(
      <DomTextArea
        props={{ bareKeys: true, value: 'notes', rows: 4 }}
        context={context({
          caret: { variant: 'glow', animation: 'steady', width: 3, fit: 'line' },
        })}
      />,
    );
    try {
      const textarea = mounted.container.querySelector<HTMLTextAreaElement>('textarea');
      expect(textarea).not.toBeNull();
      if (!textarea) return;
      fixRect(textarea, 30, 40, 220, 90);
      act(() => {
        textarea.focus();
        textarea.dispatchEvent(new FocusEvent('focus'));
      });
      expect(document.querySelector('[data-kgx-caret]')).toBeNull();
    } finally {
      mounted.unmount();
    }
  });
});

describe('a slider that is dragged', () => {
  const drag = () => {
    const heard: string[] = [];
    const tell = (name: string) => (value?: number) =>
      void heard.push(value === undefined ? name : `${name} ${value}`);
    const props = {
      min: 0,
      max: 100,
      step: 1,
      value: 40,
      onPressStart: tell('start'),
      onPressEnd: tell('end'),
      onChange: tell('change'),
      onChangeEnd: tell('settled'),
    };
    const mounted = mount(<DomRangeInput props={props} />);
    const input = mounted.container.querySelector('input');
    if (!input) throw new Error('No slider');
    input.getBoundingClientRect = () => new DOMRect(0, 0, 200, 20);
    const fire = (type: string, clientX: number) =>
      act(
        () =>
          void input.dispatchEvent(
            new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX }),
          ),
      );
    return { heard, fire, unmount: mounted.unmount };
  };

  it('settles once, where it is let go', () => {
    const { heard, fire, unmount } = drag();
    fire('pointerdown', 100);
    fire('pointermove', 120);
    fire('pointerup', 160);
    expect(heard).toEqual(['start', 'change 50', 'change 60', 'end', 'change 80', 'settled 80']);
    unmount();
  });

  it('goes back and settles nothing when the system takes the finger away', () => {
    const { heard, fire, unmount } = drag();
    fire('pointerdown', 100);
    fire('pointercancel', 160);
    expect(heard).toEqual(['start', 'change 50', 'end', 'change 40']);
    unmount();
  });
});
