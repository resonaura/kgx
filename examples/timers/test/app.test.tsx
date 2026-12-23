// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** One controller, looked at from a phone, from a tablet and from a sofa at the same time. */

import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KgxUiProvider, type AdaptiveFacts, type KgxUiProviderProps } from '@kgx/ui';
import { MINUTE, SAMPLE, Timers, TimersApp } from '../src/index.js';

vi.mock('react-native', async () => import('react-native-web'));
vi.mock('react-native-svg', () => ({ SvgXml: () => null }));
vi.mock('expo-gl', () => ({}));
const { REACT_NATIVE_CONTENT_HOST } = await import('@kgx/renderer-mobile');

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const TV: AdaptiveFacts = {
  device: 'tv',
  input: { available: ['remote'], active: 'remote', hover: false },
};
const roots: Root[] = [];
let timers: Timers;
beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  HTMLElement.prototype.scrollIntoView = () => undefined;
  timers = new Timers(SAMPLE);
});
afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

interface Place {
  readonly width: number;
  readonly height: number;
  readonly adaptive?: AdaptiveFacts;
  readonly contentHost?: KgxUiProviderProps['contentHost'];
}

function show({ width, height, ...rest }: Place, node: ReactNode = <TimersApp timers={timers} />) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  act(() =>
    root.render(
      <KgxUiProvider viewportWidth={width} viewportHeight={height} {...rest}>
        {node}
      </KgxUiProvider>,
    ),
  );
  return container;
}
const press = (container: ParentNode, id: string) =>
  act(() => container.querySelector<HTMLElement>(`[id="${id}"]`)?.click());
const pass = (milliseconds: number) => act(() => void vi.advanceTimersByTime(milliseconds));

describe.each<[string, KgxUiProviderProps['contentHost']]>([
  ['a browser', undefined],
  ['React Native', REACT_NATIVE_CONTENT_HOST],
])('timers drawn by %s', (_name, contentHost) => {
  it('are the same on every screen, whoever starts one', () => {
    const phone = show({ width: 390, height: 844, contentHost });
    const sofa = show({ width: 960, height: 540, adaptive: TV, contentHost });
    press(phone, 'act-tea');
    pass(3000);
    expect(phone.textContent).toContain('3:57');
    expect(sofa.textContent).toContain('Running, 3:57');
    press(sofa, 'timer-tea');
    pass(5000);
    expect(phone.textContent).toContain('Paused, 3:57');
  });

  it('wake nobody while nothing runs', () => {
    const ticking = new Set<unknown>();
    const [start, stop] = [globalThis.setInterval, globalThis.clearInterval];
    vi.spyOn(globalThis, 'setInterval').mockImplementation((handler, every, ...rest) => {
      const id = start(handler, every, ...rest);
      ticking.add(id);
      return id;
    });
    vi.spyOn(globalThis, 'clearInterval').mockImplementation((id) => {
      ticking.delete(id);
      stop(id);
    });
    show({ width: 390, height: 844, contentHost });
    expect(ticking.size).toBe(0);
    act(() => timers.act({ id: 'tea', want: 'run' }));
    expect(ticking.size).toBe(1);
    pass(4 * MINUTE + 1000);
    expect(ticking.size).toBe(0);
  });
});

it('opens the rest with a held button of the remote, and Back closes it', () => {
  const sofa = show({ width: 960, height: 540, adaptive: TV });
  const tile = sofa.querySelector<HTMLElement>('[id="timer-eggs"]');
  const key = (name: string, repeat = false) =>
    act(
      () =>
        void document.activeElement?.dispatchEvent(
          new KeyboardEvent('keydown', { key: name, repeat, bubbles: true, cancelable: true }),
        ),
    );
  act(() => tile?.focus());
  key('Enter');
  key('Enter', true);
  expect(sofa.textContent).toContain('Start over');
  expect(timers.getSnapshot()[3].endsAt).toBeUndefined();
  key('Escape');
  expect(sofa.textContent).not.toContain('Start over');
});

it('changes a length in a dialog', () => {
  const tablet = show({ width: 1024, height: 768 });
  press(tablet, 'edit-tea');
  expect(document.body.textContent).toContain('Length: 4 min');
  const more = [...document.querySelectorAll<HTMLElement>('button')].find((button) =>
    /increase|more/i.test(button.getAttribute('aria-label') ?? ''),
  );
  act(() => more?.click());
  expect(timers.getSnapshot()[0].length).toBe(5 * MINUTE);
});
