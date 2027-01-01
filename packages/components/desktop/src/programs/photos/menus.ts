/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import { rotate, printPhotos, sharePhotos, duplicate } from './view/actions.js';
import type { PhotosSession } from './session.js';

const RULE = 'separator' as const;

/** Menu bar entries for Photos. */
export function photosMenus(session: PhotosSession): readonly BarMenu[] {
  const s = session.state.state();
  const { openId, chosen, editing, collection, copied, scale } = s;
  const ids = openId === null ? [...chosen] : [openId];
  const picked = s.photos.filter(({ id }) => ids.includes(id));
  const none = picked.length === 0 || editing;
  const deleted = collection === 'deleted';
  const hiddenMode = collection === 'hidden' || picked.some(({ hidden }) => hidden);
  const pictures = picked.some(({ mediaType }) => mediaType === 'image');
  const loved = !none && picked.every(({ favorite }) => favorite);
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: 'New Album…',
          onSelect: () => session.set({ albumSheet: { id: null, smart: false } }),
        },
        {
          label: 'New Smart Album…',
          onSelect: () => session.set({ albumSheet: { id: null, smart: true } }),
        },
        RULE,
        {
          label: 'Import…',
          disabled: !session.media?.importLocal,
          onSelect: () => void session.importFiles(),
        },
        {
          label: 'Export…',
          disabled: none || hiddenMode,
          onSelect: () => void sharePhotos(session, picked),
        },
        {
          label: 'Print…',
          shortcut: '⌘P',
          disabled: none || hiddenMode || !pictures || !session.media?.print,
          onSelect: () => printPhotos(session, picked),
        },
        RULE,
        { label: 'Accounts', onSelect: () => session.set({ accountsOpen: true }) },
        { label: 'Sync', disabled: s.syncing, onSelect: () => void session.refreshAll() },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        {
          label: 'Undo',
          shortcut: '⌘Z',
          disabled: !editing,
          onSelect: () => session.desk.undo(),
        },
        {
          label: 'Redo',
          shortcut: '⇧⌘Z',
          disabled: !editing,
          onSelect: () => session.desk.redo(),
        },
        RULE,
        {
          label: 'Select All',
          shortcut: '⌘A',
          disabled: openId !== null,
          onSelect: () => session.set({ chosen: new Set(session.shown().map(({ id }) => id)) }),
        },
        {
          label: 'Delete',
          disabled: none || deleted,
          onSelect: () => session.remove(ids),
        },
      ],
    },
    {
      id: 'image',
      label: 'Image',
      items: [
        {
          label: loved ? 'Remove from Favorites' : 'Add to Favorites',
          disabled: none || deleted,
          onSelect: () => session.toggleFavorite(...ids),
        },
        {
          label: 'Rotate Left',
          shortcut: '⌘R',
          disabled: none || deleted || !pictures,
          onSelect: () => rotate(session, ids),
        },
        {
          label: 'Duplicate',
          disabled: none || deleted || hiddenMode,
          onSelect: () => void duplicate(session, picked),
        },
        {
          label: collection === 'hidden' ? 'Unhide' : 'Hide',
          disabled: none || deleted,
          onSelect: () => session.hide(ids, collection !== 'hidden'),
        },
        RULE,
        {
          label: 'Copy Edits',
          disabled: none || picked.length !== 1 || !picked[0]?.edit,
          onSelect: () => session.set({ copied: picked[0]?.edit ?? null }),
        },
        {
          label: 'Paste Edits',
          disabled: none || deleted || !copied || !pictures,
          onSelect: () =>
            session.pasteEdit(picked.filter(({ mediaType }) => mediaType === 'image')),
        },
        {
          label: 'Revert to Original',
          disabled: none || !picked.some(({ edit }) => edit !== null),
          onSelect: () => session.setEdit(ids, null),
        },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        {
          label: 'Years',
          checked: collection === 'library' && scale === 'years',
          onSelect: () => session.look('years'),
        },
        {
          label: 'Months',
          checked: collection === 'library' && scale === 'months',
          onSelect: () => session.look('months'),
        },
        {
          label: 'All Photos',
          checked: collection === 'library' && scale === 'all',
          onSelect: () => session.look('all'),
        },
        RULE,
        {
          label: 'Zoom In',
          shortcut: '⌘+',
          onSelect: () => (openId === null ? session.zoomTiles(1) : session.desk.stepZoom(1)),
        },
        {
          label: 'Zoom Out',
          shortcut: '⌘-',
          onSelect: () => (openId === null ? session.zoomTiles(-1) : session.desk.stepZoom(-1)),
        },
        RULE,
        {
          label: 'Info',
          shortcut: '⌘I',
          checked: s.info,
          onSelect: () => session.set({ info: !s.info }),
        },
        {
          label: 'Slideshow',
          disabled: editing || hiddenMode || s.photos.length === 0,
          onSelect: () =>
            session.set({ slideshow: none ? session.shown().map(({ id }) => id) : ids }),
        },
      ],
    },
  ];
}
