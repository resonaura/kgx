/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import { PhotosApp, PhotosSession } from '../../src/programs/photos/index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let hostEl: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  hostEl?.remove();
  hostEl = null;
});

function mount(node: React.ReactElement): HTMLDivElement {
  hostEl = document.createElement('div');
  document.body.appendChild(hostEl);
  root = createRoot(hostEl);
  act(() => root!.render(<KgxUiProvider design={mizu}>{node}</KgxUiProvider>));
  return hostEl;
}

describe('PhotosApp UI & cross-provider deduplication view', () => {
  it('shows a photo of two providers once, says where it is kept, and opens the accounts', () => {
    const session = new PhotosSession();
    const capturedAt = Date.UTC(2026, 8, 20, 12, 0, 0);

    session.injectProviderRecords('immich', [
      {
        id: 'immich:1',
        source: 'immich',
        sourceId: '1',
        filename: 'Kyoto_Temple.HEIC',
        mediaType: 'image',
        takenAt: capturedAt,
        width: 4032,
        height: 3024,
        checksum: 'shared-sha1-kyoto',
        cameraModel: 'iPhone 16 Pro',
        locationLabel: 'Kyoto, Japan',
        favorite: false,
      },
      {
        id: 'immich:2',
        source: 'immich',
        sourceId: '2',
        filename: 'Matcha.JPG',
        mediaType: 'image',
        takenAt: capturedAt + 120_000,
        width: 3024,
        height: 3024,
        checksum: 'immich-only-matcha',
        favorite: true,
      },
    ]);

    session.injectProviderRecords('icloud', [
      {
        id: 'icloud:1',
        source: 'icloud',
        sourceId: '1',
        filename: 'Kyoto_Temple.JPG',
        mediaType: 'image',
        takenAt: capturedAt,
        width: 2016,
        height: 1512,
        checksum: 'shared-sha1-kyoto',
        favorite: true,
      },
    ]);

    const el = mount(<PhotosApp session={session} />);

    // Three files are two photos, and the one that is in two places is there once.
    const tile = (name: string) =>
      el.querySelector(`[data-kgx-kind="photos-tile"][aria-label="${name}"]`);
    act(() => session.set({ collection: 'favorites' }));
    expect(session.shown().map(({ filename }) => filename)).toEqual(
      expect.arrayContaining(['Kyoto_Temple.HEIC', 'Matcha.JPG']),
    );
    expect(el.textContent).toContain('Photos: 2');
    expect(tile('Kyoto_Temple.HEIC')).not.toBeNull();
    expect(tile('Matcha.JPG')).not.toBeNull();

    // Two presses open it, and its information says where it is kept.
    const kyoto = session.shown().find(({ filename }) => filename.startsWith('Kyoto'));
    act(() => {
      session.set({ info: true });
      session.open(kyoto?.id ?? null);
    });
    expect(el.querySelector('[data-kgx-kind="photos-large"]')).not.toBeNull();
    const origin = el.querySelector('[data-kgx-kind="photos-origin"]');
    expect(origin?.textContent).toContain('Stored in Several Places: 2');
    expect(origin?.textContent).toContain('Immich');
    expect(origin?.textContent).toContain('iCloud');
    expect(el.textContent).toContain('Kyoto, Japan');

    act(() => {
      session.open(null);
      session.set({ accountsOpen: true });
    });
    expect(document.body.textContent).toContain('Photo Library Accounts');
    expect(document.body.textContent).toContain('Immich');
    expect(document.body.textContent).toContain('iCloud Photos');
  });
});
