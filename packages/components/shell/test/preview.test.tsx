/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { HostCanvasProps, UiContentHost } from '@kgx/host';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import { LivePreview } from '../src/index.js';
import { screen, type Screen } from './fixtures/screen.js';

let shown: Screen | undefined;
afterEach(() => {
  shown?.close();
  shown = undefined;
});

const stop = vi.fn();
const attach = vi.fn((_canvas: HTMLCanvasElement) => stop);
afterEach(() => vi.clearAllMocks());

it('hands the element of the page to the service and takes it back', () => {
  shown = screen(<LivePreview attach={attach} width={64} height={36} />);
  expect(attach).toHaveBeenCalledTimes(1);
  expect(attach.mock.calls[0]?.[0]).toBe(shown.all('canvas')[0]);
  shown.render(null);
  expect(stop).toHaveBeenCalledTimes(1);
});

it('draws on the canvas that the engine lends, which is no element of the page', () => {
  const lent = document.createElement('canvas');
  function Lend({ onCanvasReady }: HostCanvasProps): null {
    React.useLayoutEffect(() => {
      onCanvasReady?.(lent);
      return () => onCanvasReady?.(null);
    }, [onCanvasReady]);
    return null;
  }
  const root = createRoot(document.createElement('div'));
  const contentHost: UiContentHost = Object.create(DOM_HOST_ADAPTER, {
    renderCanvas: { value: (props: HostCanvasProps) => <Lend {...props} /> },
  });
  act(() =>
    root.render(
      <KgxUiProvider host={DOM_HOST_ADAPTER} contentHost={contentHost} design={mizu}>
        <LivePreview attach={attach} width={64} height={36} />
      </KgxUiProvider>,
    ),
  );
  expect(attach).toHaveBeenCalledWith(lent);
  act(() => root.unmount());
  expect(stop).toHaveBeenCalledTimes(1);
});
