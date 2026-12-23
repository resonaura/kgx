// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { KgxUiProvider, useAdaptive, type AdaptiveFacts, type AdaptiveSource } from '@kgx/ui';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.replaceChildren();
});

class Device implements AdaptiveSource {
  private readonly listeners = new Set<() => void>();
  private top = 0;
  get = (): AdaptiveFacts => ({ safeArea: { top: this.top, right: 0, bottom: 0, left: 0 } });
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  setTop(top: number): void {
    this.top = top;
    for (const listener of this.listeners) listener();
  }
}

function Page() {
  return <i>{useAdaptive((environment) => environment.safeArea.top)}</i>;
}

function App({ device }: { readonly device: Device }) {
  // An app measures the insets in its own effect, which runs after those of what is inside it.
  React.useLayoutEffect(() => device.setTop(24), [device]);
  return (
    <KgxUiProvider adaptive={device}>
      <Page />
    </KgxUiProvider>
  );
}

it('hears what the device said before anybody listened, and what it says later', () => {
  const page = document.createElement('div');
  document.body.append(page);
  root = createRoot(page);
  const device = new Device();
  act(() => root?.render(<App device={device} />));
  expect(page.querySelector('i')?.textContent).toBe('24');
  act(() => device.setTop(40));
  expect(page.querySelector('i')?.textContent).toBe('40');
});
