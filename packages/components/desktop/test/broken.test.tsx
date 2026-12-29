/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { KgxUiProvider } from '@kgx/ui';
import { ProgramGuard } from '../src/programs/broken.js';

it('keeps the trouble of a program in its window, and lets it be tried again', () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const container = document.createElement('div');
  const root = createRoot(container);
  let broken = true;
  const Program = () => {
    if (broken) throw new Error('no such thing');
    return <>Drawn</>;
  };
  act(() => {
    root.render(
      <KgxUiProvider>
        The desktop
        <ProgramGuard>
          <Program />
        </ProgramGuard>
      </KgxUiProvider>,
    );
  });
  expect(container.textContent).toContain('The desktop');
  expect(container.textContent).toContain('This program stopped because of an error.');
  broken = false;
  act(() => {
    container
      .querySelector('button, [role="button"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  expect(container.textContent).toContain('Drawn');
  act(() => root.unmount());
  quiet.mockRestore();
});
