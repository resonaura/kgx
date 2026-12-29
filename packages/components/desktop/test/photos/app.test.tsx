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
  it('merges Immich + iCloud duplicates, renders source badges, opens lightbox and accounts dialog', () => {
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

    // 3 inputs merged cleanly into 2 unique photos with 1 duplicate removed:
    expect(el.textContent).toContain('Duplicates merged: 1');
    expect(el.textContent).toContain('Kyoto_Temple.HEIC');
    expect(el.textContent).toContain('Matcha.JPG');

    // Open lightbox on the merged photo and inspect provenance:
    const tiles = el.querySelectorAll('[data-kgx-kind="photos-tile"]');
    expect(tiles.length).toBe(2);
    const kyotoTile = [...tiles].find((t) => t.textContent?.includes('Kyoto_Temple.HEIC'));
    expect(kyotoTile?.textContent).toContain('Immich');
    expect(kyotoTile?.textContent).toContain('iCloud');

    const openBtn = kyotoTile?.querySelector('[aria-label="Kyoto_Temple.HEIC"]');
    expect(openBtn).not.toBeNull();
    act(() => {
      (openBtn as HTMLElement).click();
    });
    const lightbox = el.querySelector('[data-kgx-kind="photos-lightbox"]');
    expect(lightbox).not.toBeNull();
    expect(lightbox?.textContent).toContain('Deduplicated (2 copies)');
    expect(lightbox?.textContent).toContain('Exact checksum match');
    expect(lightbox?.textContent).toContain('Kyoto, Japan');

    // Close lightbox & open Accounts dialog:
    act(() => session.set({ selectedId: null, accountsOpen: true }));
    expect(document.body.textContent).toContain('Photo Library Accounts');
    expect(document.body.textContent).toContain('Immich');
    expect(document.body.textContent).toContain('iCloud Photos');
  });
});
