/* SPDX-License-Identifier: Apache-2.0. */
// A fake host for the conformance tests: it sends host messages, keeps what the runtime says,
// and renders roots into happy-dom containers.
import { act, type ElementType, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach } from 'vitest';
import {
  PROTOCOL_VERSION,
  Runtime,
  type Props,
  type RuntimeMessage,
  type ServiceAccess,
  type Surface,
} from '../src/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

export interface FakeSurface {
  readonly container: HTMLElement;
  readonly windows: Props[];
  unmounted: boolean;
}

const runtimes = new Set<Runtime>();
afterEach(() => {
  for (const runtime of runtimes) act(() => runtime.dispose());
  runtimes.clear();
});

export function fakeHost(options: {
  readonly components: Readonly<Record<string, ElementType>>;
  readonly services?: ServiceAccess;
  readonly wrap?: (element: ReactElement) => ReactElement;
}) {
  const messages: RuntimeMessage[] = [];
  const surfaces = new Map<string, FakeSurface>();
  const wrap = options.wrap ?? ((element: ReactElement) => element);
  const runtime = new Runtime({
    components: options.components,
    services: options.services,
    version: '0.0.0-test',
    catalogue: 'digest-1',
    send: (message) => messages.push(message),
    surfaces: (root, window): Surface => {
      const container = document.createElement('div');
      document.body.append(container);
      const reactRoot = createRoot(container);
      const surface: FakeSurface = { container, windows: window ? [window] : [], unmounted: false };
      surfaces.set(root, surface);
      return {
        render: (element) => act(() => reactRoot.render(wrap(element))),
        update: (next) => surface.windows.push(next),
        unmount: () => {
          act(() => reactRoot.unmount());
          container.remove();
          surface.unmounted = true;
        },
      };
    },
  });
  runtimes.add(runtime);
  return {
    runtime,
    messages,
    surfaces,
    /** Sends `message` with the protocol version and returns what the runtime said back. */
    send(message: Record<string, unknown>): RuntimeMessage[] {
      const from = messages.length;
      runtime.receive({ v: PROTOCOL_VERSION, ...message });
      return messages.slice(from);
    },
    html: (root: string) => surfaces.get(root)?.container.innerHTML ?? '',
  };
}

/** Lets pending promises (ref calls, service calls) settle. */
export const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
