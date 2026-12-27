/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import { highlight } from './editor/keys.js';
import { ALL, SORTS, TRASH, type Note, type Preferences } from './library/types.js';
import { sorted, titleOf } from './library/view.js';
import type { NotesSession } from './session.js';
import {
  align,
  check,
  chosenKind,
  chosenMarks,
  indent,
  insertTable,
  setKind,
  toggle,
  toggleQuote,
} from './text/style.js';
import { textBlocksIn } from './text/choice.js';
import type { Draft, Kind } from './text/types.js';

export const SORT_NAMES = {
  edited: 'Date Edited',
  created: 'Date Created',
  title: 'Title',
} as const;

const RULE = 'separator' as const;

/** Where a note can go. */
export function moveMenu(session: NotesSession, note: Note): readonly MenuEntry[] {
  return [
    ...session.store
      .state()
      .folders.filter(({ rule }) => !rule)
      .map(({ id, name }): MenuEntry => ({
        label: name,
        checked: id === note.folder && note.deleted === undefined,
        onSelect: () => session.move(note.id, id),
      })),
    RULE,
    {
      label: 'New Folder…',
      onSelect: () => session.set({ dialog: { kind: 'folder', move: note.id } }),
    },
  ];
}

function lockEntry(session: NotesSession, note: Note): readonly MenuEntry[] {
  const { id } = note;
  if (!note.sealed) {
    return [
      {
        label: 'Lock…',
        disabled: !session.canLock(),
        onSelect: () => session.set({ dialog: { kind: 'lock', note: id } }),
      },
    ];
  }
  return session.isOpen(note)
    ? [
        { label: 'Close Lock', onSelect: () => session.close(id) },
        { label: 'Remove Lock', onSelect: () => session.removeLock(id) },
      ]
    : [];
}

/** What can be done with a note: the menu of a row, and of the note that is open. */
export function noteMenu(session: NotesSession, note: Note): readonly MenuEntry[] {
  const { id } = note;
  if (note.deleted !== undefined) {
    return [
      { label: 'Recover', onSelect: () => session.restore(id) },
      { label: 'Recover To', submenu: moveMenu(session, note) },
      RULE,
      { label: 'Delete Now…', destructive: true, onSelect: () => session.remove(id) },
    ];
  }
  return [
    { label: note.pinned ? 'Unpin' : 'Pin', onSelect: () => session.pin(id) },
    ...(session.canOpenInEditor()
      ? [
          {
            label: 'Open in Editor',
            disabled: Boolean(note.sealed),
            onSelect: () => void session.openInEditor(id),
          },
        ]
      : []),
    ...lockEntry(session, note),
    { label: 'Move To', submenu: moveMenu(session, note) },
    { label: 'Duplicate', disabled: Boolean(note.sealed), onSelect: () => session.duplicate(id) },
    RULE,
    { label: 'Delete', destructive: true, onSelect: () => session.remove(id) },
  ];
}

export function shareMenu(session: NotesSession): readonly MenuEntry[] {
  const { host } = session;
  return [
    ...(session.canOpenInEditor()
      ? [
          {
            label: 'Open in Editor',
            disabled: Boolean(session.note()?.sealed),
            onSelect: () => void session.openInEditor(),
          },
          RULE,
        ]
      : []),
    { label: 'Copy as Text', onSelect: () => session.copyText() },
    RULE,
    { label: 'Export as Markdown…', onSelect: () => void session.export('markdown') },
    { label: 'Export as Web Page…', onSelect: () => void session.export('html') },
    { label: 'Export as Text…', onSelect: () => void session.export('text') },
    ...(host.print
      ? [RULE, { label: 'Print…', shortcut: '⌘P', onSelect: () => session.print() }]
      : []),
  ];
}

const prefer =
  (session: NotesSession, next: Partial<Preferences>): (() => void) =>
  () =>
    session.prefer(next);

export function listMenu(session: NotesSession): readonly MenuEntry[] {
  const { sort, grouped, gallery } = session.store.state().preferences;
  const { files } = session.view.state();
  const show = (next: boolean): void => {
    session.prefer({ gallery: next });
    session.set({ files: false, reading: false });
  };
  return [
    { label: 'As List', checked: !gallery && !files, onSelect: () => show(false) },
    { label: 'As Gallery', checked: gallery && !files, onSelect: () => show(true) },
    {
      label: 'Attachments',
      checked: files,
      onSelect: () => session.set({ files: !files, reading: false }),
    },
    RULE,
    {
      label: 'Sort By',
      submenu: SORTS.map((id) => ({
        label: SORT_NAMES[id],
        checked: id === sort,
        onSelect: prefer(session, { sort: id }),
      })),
    },
    {
      label: 'Group by Date',
      checked: grouped,
      disabled: sort === 'title',
      onSelect: prefer(session, { grouped: !grouped }),
    },
  ];
}

const KINDS: readonly (readonly [Kind, string, string])[] = [
  ['title', 'Title', '⇧⌘T'],
  ['heading', 'Heading', '⇧⌘H'],
  ['subheading', 'Subheading', '⇧⌘J'],
  ['body', 'Body', '⇧⌘B'],
  ['mono', 'Monostyled', '⇧⌘M'],
];
const LISTS: readonly (readonly [Kind, string, string])[] = [
  ['bullet', 'Bulleted List', '⇧⌘7'],
  ['dash', 'Dashed List', '⇧⌘8'],
  ['number', 'Numbered List', '⇧⌘9'],
  ['check', 'Checklist', '⇧⌘L'],
];

function formatMenu(session: NotesSession): readonly MenuEntry[] {
  const draft = session.writer()?.state().draft;
  const none = !draft || session.note()?.deleted !== undefined;
  const kind = draft ? chosenKind(draft) : null;
  const marks = draft ? chosenMarks(draft) : {};
  const entry = (
    label: string,
    shortcut: string | undefined,
    change: (now: Draft) => Draft,
    checked?: boolean,
  ): MenuEntry => ({
    label,
    disabled: none,
    onSelect: () => session.act(change),
    ...(shortcut ? { shortcut } : {}),
    ...(checked === undefined ? {} : { checked }),
  });
  const kinds = (list: typeof KINDS) =>
    list.map(([id, label, keys]) => entry(label, keys, (now) => setKind(now, id), kind === id));
  return [
    ...kinds(KINDS),
    RULE,
    ...kinds(LISTS),
    entry('Block Quote', "⌘'", toggleQuote),
    entry('Mark as Checked', '⇧⌘U', (now) =>
      check(
        now,
        textBlocksIn(now).map(({ id }) => id),
        session.store.state().preferences.sortChecked,
      ),
    ),
    RULE,
    {
      label: 'Font',
      disabled: none,
      submenu: [
        entry('Bold', '⌘B', (now) => toggle(now, 'bold'), marks.bold === true),
        entry('Italic', '⌘I', (now) => toggle(now, 'italic'), marks.italic === true),
        entry('Underline', '⌘U', (now) => toggle(now, 'underline'), marks.underline === true),
        entry('Strikethrough', '⇧⌘X', (now) => toggle(now, 'strike'), marks.strike === true),
        entry('Highlight', '⇧⌘E', highlight, marks.highlight !== undefined),
      ],
    },
    {
      label: 'Text',
      disabled: none,
      submenu: [
        entry('Align Left', undefined, (now) => align(now, 'left')),
        entry('Centre', undefined, (now) => align(now, 'center')),
        entry('Align Right', undefined, (now) => align(now, 'right')),
      ],
    },
    {
      label: 'Indentation',
      disabled: none,
      submenu: [
        entry('Increase', '⌘]', (now) => indent(now, 1)),
        entry('Decrease', '⌘[', (now) => indent(now, -1)),
      ],
    },
    RULE,
    entry('Table', undefined, insertTable),
    {
      label: 'Link…',
      disabled: none,
      shortcut: '⌘K',
      onSelect: () => session.set({ dialog: { kind: 'link' } }),
    },
    { label: 'Attach File…', disabled: none, onSelect: () => void session.chooseFiles() },
  ];
}

const ZOOMS = [0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.5] as const;
export function zoom(session: NotesSession, by: -1 | 0 | 1): void {
  const { zoom: now } = session.view.state();
  const next =
    by === 0
      ? 1
      : by > 0
        ? (ZOOMS.find((step) => step > now + 0.01) ?? now)
        : (ZOOMS.findLast((step) => step < now - 0.01) ?? now);
  session.set({ zoom: next });
}

export const startFind = (session: NotesSession): void =>
  session.set({ find: session.view.state().find ?? { query: '', at: 0 } });

export const startSearch = (session: NotesSession): void =>
  session.set({ searching: session.view.state().searching + 1, files: false, reading: false });

/** Notes that were edited last, wherever they are. */
export function recentMenu(session: NotesSession): readonly MenuEntry[] {
  const kept = session.store.state().notes.filter(({ deleted }) => deleted === undefined);
  return sorted(kept, 'edited')
    .slice(0, 8)
    .map((note) => ({
      label: titleOf(note).slice(0, 48),
      checked: note.id === session.view.state().note,
      onSelect: () =>
        session.select(note.id, { place: ALL, query: '', files: false, reading: true }),
    }));
}

/** The menus of the program for the bar at the top of the screen. */
export function notesMenus(session: NotesSession): readonly BarMenu[] {
  const { preferences } = session.store.state();
  const { place, zoom: size } = session.view.state();
  const note = session.note();
  const writer = session.writer();
  const { canUndo = false, canRedo = false } = writer?.state() ?? {};
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        { label: 'New Note', shortcut: '⌘N', onSelect: () => session.create() },
        {
          label: 'New Folder…',
          shortcut: '⇧⌘N',
          onSelect: () => session.set({ dialog: { kind: 'folder' } }),
        },
        {
          label: 'New Smart Folder…',
          onSelect: () => session.set({ dialog: { kind: 'smart' } }),
        },
        RULE,
        { label: 'Import…', onSelect: () => void session.importTexts() },
        { label: 'Sync Accounts…', onSelect: () => session.set({ dialog: { kind: 'sync' } }) },
        ...(note ? [RULE, ...shareMenu(session)] : []),
        RULE,
        { label: 'Settings…', onSelect: () => session.set({ dialog: { kind: 'settings' } }) },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        { label: 'Undo', shortcut: '⌘Z', disabled: !canUndo, onSelect: () => writer?.undo() },
        { label: 'Redo', shortcut: '⇧⌘Z', disabled: !canRedo, onSelect: () => writer?.redo() },
        RULE,
        {
          label: 'Find in Note…',
          shortcut: '⌘F',
          disabled: !writer,
          onSelect: () => startFind(session),
        },
        { label: 'Search Notes…', shortcut: '⇧⌘F', onSelect: () => startSearch(session) },
        RULE,
        {
          label: 'Results of Sums',
          checked: preferences.maths,
          onSelect: prefer(session, { maths: !preferences.maths }),
        },
        ...(place === TRASH
          ? [
              RULE,
              {
                label: 'Empty Recently Deleted…',
                onSelect: () => session.set({ dialog: { kind: 'empty' } }),
              },
            ]
          : []),
      ],
    },
    { id: 'format', label: 'Format', items: formatMenu(session) },
    {
      id: 'view',
      label: 'View',
      items: [
        {
          label: 'Show Folders',
          checked: preferences.sidebar,
          onSelect: prefer(session, { sidebar: !preferences.sidebar }),
        },
        {
          label: 'Show Note Count',
          checked: preferences.counts,
          onSelect: prefer(session, { counts: !preferences.counts }),
        },
        RULE,
        ...listMenu(session),
        RULE,
        { label: 'Zoom In', shortcut: '⌘+', onSelect: () => zoom(session, 1) },
        { label: 'Zoom Out', shortcut: '⌘−', onSelect: () => zoom(session, -1) },
        { label: 'Actual Size', disabled: size === 1, onSelect: () => zoom(session, 0) },
      ],
    },
    ...(note
      ? [
          {
            id: 'note',
            label: 'Note',
            items: [
              ...noteMenu(session, note),
              RULE,
              { label: 'Recent Notes', submenu: recentMenu(session) },
            ],
          },
        ]
      : []),
  ];
}
