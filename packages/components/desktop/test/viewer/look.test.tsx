// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider, type FileEntry } from '@kgx/ui';
import { framesOf } from '../../src/programs/media/formats/index.js';
import { previewOf } from '../../src/programs/media/preview.js';
import { QuickView } from '../../src/programs/media/quickview.js';
import { base64ToBytes } from '../../src/programs/media/types.js';
import { PICTURES } from '../fixtures/pictures.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const NOTES: FileEntry = {
  id: 'app/notes',
  type: 'file',
  parentId: 'Applications',
  name: 'Notes',
  kind: 'Application',
  size: 8_500_000,
  modified: new Date(2026, 7, 26, 22, 50, 26).getTime(),
  info: { Version: '11.0' },
  icon: (size) => <i data-size={size} />,
};

describe('Quick View', () => {
  it('shows the icon, the version, the size and the age of a program, and opens it', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(960);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(620);
    const read = vi.fn(async () => new Uint8Array());
    const onOpen = vi.fn();
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    cleanups.push(() => act(() => root.unmount()));
    await act(async () => {
      root.render(
        <KgxUiProvider design={mizu} mode="light" viewport={{ reducedMotion: true }}>
          <QuickView
            entry={NOTES}
            beside={[NOTES]}
            media={{ read }}
            onSelect={() => undefined}
            onClose={() => undefined}
            onOpen={onOpen}
          />
        </KgxUiProvider>,
      );
    });
    const card = host.querySelector('[data-kgx-kind="quick-view"]');
    expect(Number(card?.querySelector('i')?.dataset['size'])).toBeGreaterThan(140);
    expect(card?.textContent).toContain('Notes');
    expect(card?.textContent).toContain('Version 11.0');
    expect(card?.textContent).toContain('8.5 MB');
    expect(card?.textContent).toMatch(/Last modified Aug 26, 2026.*10:50:26/);
    expect(card?.querySelector('[aria-label="Share"]')).not.toBeNull();
    // A program is no file: nothing in it is read, and nothing says that it cannot be.
    expect(read).not.toHaveBeenCalled();
    const open = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Open Notes');
    await act(async () => open?.click());
    expect(onOpen).toHaveBeenCalledWith(NOTES);
  });

  it('shows the largest picture of an icon file as one that browsers read', async () => {
    const bytes = base64ToBytes(PICTURES.icns);
    const [first, second] = (await framesOf(bytes, 'a.icns')) ?? [];
    expect(first?.width).toBeGreaterThanOrEqual(second?.width ?? Infinity);
    const shown = await previewOf('A.icns', bytes);
    expect(shown).toMatchObject({ kind: 'image', src: expect.stringMatching(/^data:image\/png/) });
  });
});
