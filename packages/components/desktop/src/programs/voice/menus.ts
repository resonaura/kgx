/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import type { Message } from '../../locale/messages.js';
import { CLEARS, QUALITIES, type Clear, type Quality, type Recording } from './library/types.js';
import type { VoiceSession } from './session.js';

const RULE = 'separator' as const;
const QUALITY_NAMES: Readonly<Record<Quality, Message>> = { small: 'Compressed', full: 'Lossless' };
const clearName = (clear: Clear): Message =>
  clear === null
    ? 'Never'
    : clear === 0
      ? 'Immediately'
      : clear === 1
        ? 'After 1 Day'
        : clear === 7
          ? 'After 7 Days'
          : 'After 30 Days';

export const startSearch = (session: VoiceSession): void =>
  session.set({ searching: session.view.state().searching + 1 });

/** What can be done with a recording. */
export function recordingMenu(session: VoiceSession, recording: Recording): readonly MenuEntry[] {
  const { id, deleted, favorite, folder } = recording;
  if (deleted !== null)
    return [
      { label: 'Recover', onSelect: () => session.shelf.recover([id]) },
      { label: 'Delete Forever', destructive: true, onSelect: () => session.shelf.remove([id]) },
    ];
  const move = (to: string | null) => (): void => session.change(id, { folder: to });
  return [
    { label: 'Rename', onSelect: () => session.set({ naming: id }) },
    {
      label: favorite ? 'Unfavorite' : 'Favorite',
      onSelect: () => session.change(id, { favorite: !favorite }),
    },
    {
      label: 'Move to Folder',
      submenu: [
        { label: 'None', checked: folder === null, onSelect: move(null) },
        ...session.library.folders.map((one) => ({
          label: one.name,
          checked: one.id === folder,
          onSelect: move(one.id),
        })),
      ],
    },
    RULE,
    {
      label: 'Edit Recording',
      onSelect: () => {
        session.choose(id);
        void session.show().then(() => session.startEditing());
      },
    },
    { label: 'Duplicate', shortcut: '⌘D', onSelect: () => void session.shelf.duplicate(id) },
    {
      label: 'Export…',
      shortcut: '⌘E',
      onSelect: () => session.set({ dialog: { kind: 'export', recording: id } }),
    },
    RULE,
    {
      label: 'Delete',
      shortcut: '⌫',
      destructive: true,
      onSelect: () => session.shelf.remove([id]),
    },
  ];
}

export const folderMenu = (session: VoiceSession, folder: string): readonly MenuEntry[] => [
  { label: 'Rename', onSelect: () => session.set({ dialog: { kind: 'folder', folder } }) },
  {
    label: 'Delete Folder',
    destructive: true,
    onSelect: () => session.set({ dialog: { kind: 'remove-folder', folder } }),
  },
];

/** The menus of the program in the bar of the screen. */
export function voiceMenus(session: VoiceSession): readonly BarMenu[] {
  const { preferences } = session.library;
  const { editing, taking, pane, playing, selection, tape } = session.view.state();
  const recording = session.current();
  const free = taking !== 'yes';
  const go = (label: Message, place: string, shortcut: string): MenuEntry => ({
    label,
    shortcut,
    checked: preferences.place === place,
    onSelect: () => session.go(place),
  });
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: 'New Recording',
          shortcut: '⌘N',
          disabled: !free,
          onSelect: () => void session.record(),
        },
        {
          label: 'New Folder',
          shortcut: '⇧⌘N',
          onSelect: () => session.set({ dialog: { kind: 'folder', folder: null } }),
        },
        RULE,
        { label: 'Import Recording…', onSelect: () => void session.shelf.bring() },
        RULE,
        {
          label: 'Audio Quality',
          submenu: QUALITIES.map((quality) => ({
            label: QUALITY_NAMES[quality],
            checked: preferences.quality === quality,
            onSelect: () => session.prefer({ quality }),
          })),
        },
        {
          label: 'Clear Deleted',
          submenu: CLEARS.map((clear) => ({
            label: clearName(clear),
            checked: preferences.clear === clear,
            onSelect: () => {
              session.prefer({ clear });
              session.shelf.sweep();
            },
          })),
        },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        { label: 'Undo', shortcut: '⌘Z', disabled: !session.canUndo(), onSelect: session.undo },
        { label: 'Redo', shortcut: '⇧⌘Z', disabled: !session.canRedo(), onSelect: session.redo },
        RULE,
        ...(editing
          ? [
              { label: 'Trim', disabled: !selection, onSelect: () => session.trim() },
              { label: 'Delete Selection', disabled: !selection, onSelect: () => session.cut() },
              {
                label: 'Save as New Recording',
                disabled: !free,
                onSelect: () => void session.saveAsNew(),
              },
              RULE,
            ]
          : recording && free
            ? [...recordingMenu(session, recording), RULE]
            : []),
        { label: 'Find…', shortcut: '⌘F', onSelect: () => startSearch(session) },
      ],
    },
    {
      id: 'playback',
      label: 'Playback',
      items: [
        {
          label: playing ? 'Pause' : 'Play',
          shortcut: 'Space',
          disabled: !tape || !free,
          onSelect: () => session.toggle(),
        },
        { label: 'Jump Backward 15s', disabled: !tape || !free, onSelect: () => session.skip(-15) },
        { label: 'Jump Forward 15s', disabled: !tape || !free, onSelect: () => session.skip(15) },
        RULE,
        {
          label: 'Skip Silence',
          checked: recording?.listening.skip === true,
          disabled: !recording,
          onSelect: () => session.listen({ skip: recording?.listening.skip !== true }),
        },
        {
          label: 'Enhance Recording',
          checked: recording?.listening.enhance === true,
          disabled: !recording,
          onSelect: () => session.listen({ enhance: recording?.listening.enhance !== true }),
        },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        go('All Recordings', 'all', '⌘1'),
        go('Favorites', 'favorites', '⌘2'),
        go('Recently Deleted', 'deleted', '⌘3'),
        RULE,
        {
          label: pane === 'words' ? 'Hide Transcript' : 'Show Transcript',
          disabled: !recording || editing,
          onSelect: () => session.set({ pane: pane === 'words' ? 'wave' : 'words' }),
        },
        {
          label: preferences.sidebar ? 'Hide Sidebar' : 'Show Sidebar',
          onSelect: () => session.prefer({ sidebar: !preferences.sidebar }),
        },
      ],
    },
  ];
}
