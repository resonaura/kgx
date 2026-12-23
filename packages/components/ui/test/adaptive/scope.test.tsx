// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  AdaptiveScope,
  KgxUiProvider,
  useAdaptive,
  useWindowAdaptive,
  type AdaptiveFacts,
} from '../../src/index.js';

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
});

function Told() {
  const room = useAdaptive(({ container: { width }, breakpoint }) => `${width} ${breakpoint}`);
  const window = useWindowAdaptive(({ window: { width } }) => width);
  const place = useAdaptive(
    ({ device, direction, keyboard }) => `${device} ${direction} ${keyboard}`,
  );
  return <p>{`${room} of ${window}: ${place}`}</p>;
}
const show = (facts: AdaptiveFacts, width = 1200) =>
  act(() =>
    root.render(
      <KgxUiProvider viewportWidth={width} viewportHeight={800} adaptive={DESKTOP}>
        <Told />
        <AdaptiveScope facts={facts}>
          <Told />
        </AdaptiveScope>
      </KgxUiProvider>,
    ),
  );
const DESKTOP: AdaptiveFacts = { device: 'desktop', direction: 'ltr', keyboard: 0 };
const told = () => [...container.querySelectorAll('p')].map(({ textContent }) => textContent);

it('is a window of its own for what is inside, and nothing for what is beside', () => {
  show({ window: { width: 390, height: 844 }, device: 'phone', keyboard: 336 });
  expect(told()).toEqual(['1200 lg of 1200: desktop ltr 0', '390 xs of 390: phone ltr 336']);
});

it('follows its facts, and the surrounding window where they say nothing', () => {
  show({ direction: 'rtl' });
  expect(told()[1]).toBe('1200 lg of 1200: desktop rtl 0');
  show({ direction: 'rtl' }, 700);
  expect(told()[1]).toBe('700 sm of 700: desktop rtl 0');
  show({ window: { width: 960, height: 540 }, device: 'tv' }, 700);
  expect(told()[1]).toBe('960 md of 960: tv ltr 0');
});
