// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What a keyboard, a remote and a long press meet on a phone, over react-native-web. */
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Button,
  Combobox,
  ComboBox,
  KgxUiProvider,
  ListBox,
  Stepper,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@kgx/ui';

vi.mock('react-native', async () => import('react-native-web'));
vi.mock('react-native-svg', () => ({ SvgXml: () => <i /> }));
vi.mock('expo-gl', () => ({}));

const { REACT_NATIVE_HOST } = await import('@kgx/renderer-mobile');

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

const show = (node: React.ReactNode) =>
  act(() =>
    root.render(
      <KgxUiProvider
        host={REACT_NATIVE_HOST}
        contentHost={REACT_NATIVE_HOST}
        viewport={{ reducedMotion: true }}
      >
        {node}
      </KgxUiProvider>,
    ),
  );
/** All that a person can reach, also in a window over the page. */
const all = (role: string) => [
  ...document.querySelectorAll<HTMLElement>(
    `[role="${role}"], ${role === 'combobox' ? 'input' : role}`,
  ),
];
const stops = () =>
  [...document.querySelectorAll<HTMLElement>('[tabindex="0"], input, textarea')].filter(
    (node) => node.tabIndex >= 0,
  );
const fruit = [
  { value: 'apple', label: 'Apple' },
  { value: 'pear', label: 'Pear' },
] as const;

describe('a field that lists what it finds', () => {
  it('is one button in the page, and is typed into where the list is', () => {
    const chosen = vi.fn();
    show(<Combobox aria-label="Fruit" items={fruit} onChange={chosen} />);
    expect(stops()).toHaveLength(1);
    const door = stops()[0];
    expect(door?.getAttribute('role')).toBe('combobox');
    expect(door?.getAttribute('aria-label')).toBe('Fruit');

    act(() => door?.click());
    act(() => void vi.runOnlyPendingTimers());
    const typed = stops().find((node): node is HTMLInputElement => node.tagName === 'INPUT');
    expect(document.activeElement).toBe(typed);
    act(() => {
      if (!typed) return;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(typed, 'pe');
      typed.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const options = all('option').map((node) => node.textContent);
    expect(options).toEqual(['Pear']);
    act(() => all('option')[0]?.click());
    expect(chosen).toHaveBeenLastCalledWith('pear');
  });

  it('says what the field in it says, however it is put together', () => {
    show(
      <ComboBox>
        <ComboBox.InputGroup>
          <ComboBox.Input placeholder="Filter runtime..." />
          <ComboBox.Trigger />
        </ComboBox.InputGroup>
        <ComboBox.Popover>
          <ListBox aria-label="Runtimes" items={[]} />
        </ComboBox.Popover>
      </ComboBox>,
    );
    expect(stops().map((node) => node.getAttribute('aria-label'))).toEqual(['Filter runtime...']);
  });
});

describe('a hint', () => {
  it('comes with the focus, and goes with it', () => {
    show(
      <Tooltip delay={0}>
        <TooltipTrigger>
          <Button>Save</Button>
        </TooltipTrigger>
        <TooltipContent>Shown at once</TooltipContent>
      </Tooltip>,
    );
    expect(document.body.textContent).not.toContain('Shown at once');
    act(() => stops()[0]?.focus());
    act(() => void vi.runOnlyPendingTimers());
    expect(document.body.textContent).toContain('Shown at once');
    act(() => stops()[0]?.blur());
    act(() => void vi.runOnlyPendingTimers());
    expect(document.body.textContent).not.toContain('Shown at once');
  });
});

describe('a stepper', () => {
  const finger = (target: Element, type: string) => {
    const at = { identifier: 0, pageX: 5, pageY: 5, clientX: 5, clientY: 5, target };
    const event = new Event(type, { bubbles: true, cancelable: true });
    Reflect.set(event, 'changedTouches', [at]);
    Reflect.set(event, 'touches', type === 'touchend' ? [] : [at]);
    act(() => void target.dispatchEvent(event));
  };

  it('goes on while a finger stays, and letting go is not one more step', () => {
    let value = 50;
    const Held = () => {
      const [now, set] = React.useState(value);
      value = now;
      return <Stepper aria-label="Warmth" value={now} min={0} max={100} onChange={set} />;
    };
    show(<Held />);
    const less = document.querySelector('[aria-label="Decrease"]');
    if (!less) throw new Error('no button');
    finger(less, 'touchstart');
    for (let tenth = 0; tenth < 10; tenth++) act(() => void vi.advanceTimersByTime(100));
    const held = value;
    expect(held).toBeLessThan(48);
    finger(less, 'touchend');
    act(() => void vi.advanceTimersByTime(1_000));
    expect(value).toBe(held);
  });
});
