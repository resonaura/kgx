// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import { mizu } from '@kgx/theme-mizu';
import type { CaretStyleSpec } from '@kgx/ir';
import {
  KgxUiProvider,
  Select,
  Slider,
  SliderTick,
  Spotlight,
  Switch,
  Text,
  type AdaptiveFacts,
  type ControlSize,
} from '../../src/index.js';
import { sliderScale, sliderTicks } from '../../src/primitives/kit/slider/scale.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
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
  vi.restoreAllMocks();
});

const PHONE: AdaptiveFacts = {
  window: { width: 390, height: 844 },
  device: 'phone',
  input: { available: ['touch'], active: 'touch', hover: false },
  safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
  keyboard: 0,
  textScale: 1,
  direction: 'ltr',
};

function render(children: React.ReactNode, controlSize?: ControlSize, adaptive?: AdaptiveFacts) {
  act(() =>
    root.render(
      <KgxUiProvider
        host={DOM_HOST_ADAPTER}
        design={mizu}
        controlSize={controlSize}
        adaptive={adaptive}
        viewport={{ reducedMotion: true }}
      >
        {children}
      </KgxUiProvider>,
    ),
  );
}
const all = (kind: string) =>
  Array.from(container.querySelectorAll<HTMLElement>(`[data-kgx-kind="${kind}"]`));
const input = (name: string) => {
  const el = container.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`);
  if (!el) throw new Error('Missing input ' + name);
  return el;
};
function drag(el: HTMLInputElement, start: number, end: number) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 120, 16));
  for (const [type, clientX] of [
    ['pointerdown', start],
    ['pointermove', end],
    ['pointerup', end],
  ] as const) {
    act(() => {
      el.dispatchEvent(new PointerEvent(type, { pointerId: 1, button: 0, bubbles: true, clientX }));
    });
  }
}

describe('Platform controls', () => {
  it('keeps the phone defaults and explicit overrides, including option icons', () => {
    const controls = (
      <>
        <Switch defaultChecked />
        <Switch size="sm" />
        <Slider id="level" />
        <Select items={[{ value: 'a', label: 'Alpha', icon: <Text>Logo</Text> }]} />
      </>
    );
    render(controls);
    expect(all('switch').map((el) => el.style.width)).toEqual(['36px', '36px']);
    expect(container.querySelector<HTMLElement>('#level-thumb')?.style.width).toBe('20px');
    expect(all('picker-indicator')[0]?.style.width).toBe('20px');
    expect(container.textContent).toContain('Logo');
    render(controls, undefined, PHONE);
    expect(all('switch').map((el) => el.style.width)).toEqual(['62px', '36px']);
    expect(container.querySelector<HTMLElement>('#level-thumb')?.style.width).toBe('36px');
    expect(all('picker-indicator')).toHaveLength(0);
    expect(container.textContent).toContain('Logo');
    render(controls, 'md', PHONE);
    expect(all('switch').map((el) => el.style.width)).toEqual(['53px', '36px']);
    expect(container.querySelector<HTMLElement>('#level-thumb')?.style.width).toBe('30px');
  });

  it('snaps both handles, prevents crossing and lets coincident thumbs separate again', () => {
    const onChangeEnd = vi.fn();
    const onEditingChanged = vi.fn();
    render(
      <Slider
        label="Price"
        defaultValue={[20, 80]}
        step={10}
        segmented
        onChangeEnd={onChangeEnd}
        onEditingChanged={onEditingChanged}
      />,
    );
    expect(all('slider-tick')).toHaveLength(11);
    const lower = input('Price minimum');
    const upper = input('Price maximum');
    expect(lower.max).toBe('80');
    expect(upper.min).toBe('20');
    drag(lower, 35, 65);
    expect(onChangeEnd).toHaveBeenLastCalledWith([40, 80]);
    expect(upper.min).toBe('40');
    drag(upper, 76, -20);
    expect(onChangeEnd).toHaveBeenLastCalledWith([40, 40]);
    drag(lower, 110, 10);
    expect(onChangeEnd).toHaveBeenLastCalledWith([0, 40]);
    expect(onEditingChanged.mock.calls.flat()).toEqual([true, false, true, false, true, false]);
  });

  it('keeps captions independent of stops and restricts edits to enabled bounds', () => {
    const onChangeEnd = vi.fn();
    render(
      <Slider
        label="Gain"
        in={[-1, 1]}
        defaultValue={0}
        enabledBounds={[-0.5, 0.5]}
        step={0.1}
        neutralValue={0}
        ticks={[SliderTick(-1, 'Low'), 0, SliderTick(1, 'High')]}
        onChangeEnd={onChangeEnd}
      />,
    );
    expect(all('slider-tick').map((el) => el.textContent)).toEqual(['Low', '', 'High']);
    drag(input('Gain'), 60, 120);
    expect(onChangeEnd).toHaveBeenLastCalledWith(0.5);
    const props = {
      in: [0, 1] as const,
      step: 0.1,
      tick: (n: number) => (n === 0.3 ? SliderTick(n, 'Mid') : null),
    };
    expect(sliderTicks(props, sliderScale(props))).toEqual([{ value: 0.3, label: 'Mid' }]);
    expect(sliderScale({ min: 1, max: 0 }).disabled).toBe(true);
    expect(sliderTicks({ ticks: true }, sliderScale({ step: 1e-10 }))).toHaveLength(0);
  });

  it('scopes the prismatic default to Spotlight and respects color overrides and custom results', () => {
    const submit = vi.fn();
    const dismiss = vi.fn();
    const renderInput = vi.spyOn(DOM_HOST_ADAPTER, 'renderTextInput');
    const resolved = () => renderInput.mock.lastCall?.[1].caret;
    const show = (caret?: CaretStyleSpec) =>
      act(() =>
        root.render(
          <KgxUiProvider host={DOM_HOST_ADAPTER} design={mizu} caret={caret}>
            <Spotlight defaultValue="Files" onSubmit={submit} onDismiss={dismiss} panel="custom">
              {({ value }) => <Text>Results for {value}</Text>}
            </Spotlight>
          </KgxUiProvider>,
        ),
      );
    show();
    expect(resolved()?.variant).toBe('prismatic');
    expect(container.textContent).toContain('Results for Files');
    expect(all('spotlight-panel')).toHaveLength(0);
    for (const key of ['Enter', 'Escape'])
      act(() => {
        input('Search or Ask').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      });
    expect(submit).toHaveBeenCalledWith('Files');
    expect(dismiss).toHaveBeenCalledOnce();
    show({ color: '#ff0055' });
    expect(resolved()).toMatchObject({ variant: 'plain', color: '#ff0055' });
    show({ variant: 'glow' });
    expect(resolved()?.variant).toBe('glow');
  });
});
