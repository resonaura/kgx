/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import type { Message } from '../../locale/messages.js';
import { textBlocksIn } from '../notes/text/choice.js';
import { withMark } from '../notes/text/runs.js';
import {
  check,
  chosenKind,
  chosenMarks,
  indent,
  restyle,
  setKind,
  toggle,
} from '../notes/text/style.js';
import type { Draft, Kind, Toggle } from '../notes/text/types.js';
import { ORDERS } from './library/change.js';
import { PAPERS } from './library/types.js';
import { ORDER_NAMES, PAPER_NAMES } from './names.js';
import type { StickiesSession } from './session.js';

const RULE = 'separator' as const;
type Entry<Of> = readonly [of: Of, label: Message, keys: string];
const TOGGLES: readonly Entry<Toggle>[] = [
  ['bold', 'Bold', '⌘B'],
  ['italic', 'Italic', '⌘I'],
  ['underline', 'Underline', '⌘U'],
  ['strike', 'Strikethrough', '⇧⌘X'],
];
const KINDS: readonly Entry<Kind>[] = [
  ['title', 'Title', '⇧⌘T'],
  ['heading', 'Heading', '⇧⌘H'],
  ['subheading', 'Subheading', '⇧⌘J'],
  ['body', 'Body', '⇧⌘B'],
];
const LISTS: readonly Entry<Kind>[] = [
  ['check', 'Checklist', '⌥⌘L'],
  ['bullet', 'Bulleted List', '⇧⌘7'],
  ['dash', 'Dashed List', '⇧⌘8'],
  ['number', 'Numbered List', '⇧⌘9'],
];

const SCALES = [0.7, 0.85, 1, 1.2, 1.4, 1.7, 2, 2.5, 3] as const;
export const grow =
  (by: 1 | -1) =>
  (draft: Draft): Draft =>
    restyle(draft, (marks) => {
      const now = marks.scale ?? 1;
      const next =
        by > 0
          ? SCALES.find((one) => one > now + 0.01)
          : SCALES.findLast((one) => one < now - 0.01);
      return next === undefined ? marks : withMark(marks, 'scale', next === 1 ? undefined : next);
    });

export const toggleKind =
  (kind: Kind) =>
  (draft: Draft): Draft =>
    setKind(draft, chosenKind(draft) === kind ? 'body' : kind);

function letterMenu(session: StickiesSession): readonly MenuEntry[] {
  const { active } = session.view.state();
  const draft = active === null ? undefined : session.writer(active)?.state().draft;
  const none = draft === undefined;
  const marks = draft ? chosenMarks(draft) : {};
  const kind = draft ? chosenKind(draft) : null;
  const entry = (
    label: Message,
    shortcut: string | undefined,
    how: (now: Draft) => Draft,
    checked?: boolean,
  ): MenuEntry => ({
    label,
    disabled: none,
    onSelect: () => session.act(how),
    ...(shortcut ? { shortcut } : {}),
    ...(checked === undefined ? {} : { checked }),
  });
  return [
    { label: 'Show Fonts', shortcut: '⌘T', onSelect: () => session.host.panel('fonts') },
    ...TOGGLES.map(([key, label, keys]) =>
      entry(label, keys, (now) => toggle(now, key), marks[key] === true),
    ),
    RULE,
    entry('Bigger', '⌘+', grow(1)),
    entry('Smaller', '⌘-', grow(-1)),
    RULE,
    ...KINDS.map(([one, label, keys]) =>
      entry(label, keys, (now) => setKind(now, one), kind === one),
    ),
    RULE,
    ...LISTS.map(([one, label, keys]) => entry(label, keys, toggleKind(one), kind === one)),
    entry('Mark as Checked', '⇧⌘U', (now) =>
      check(
        now,
        textBlocksIn(now).map(({ id }) => id),
        false,
      ),
    ),
    entry('Increase Indentation', '⌘]', (now) => indent(now, 1)),
    entry('Decrease Indentation', '⌘[', (now) => indent(now, -1)),
    RULE,
    { label: 'Show Colors', shortcut: '⇧⌘C', onSelect: () => session.host.panel('colors') },
  ];
}

const paperMenu = (session: StickiesSession): readonly MenuEntry[] =>
  PAPERS.map((paper, at) => ({
    label: PAPER_NAMES[paper],
    shortcut: `⌘${at + 1}`,
    checked: session.sticky()?.paper === paper,
    disabled: !session.sticky(),
    onSelect: () => session.paint(paper),
  }));

const orderMenu = (session: StickiesSession): readonly MenuEntry[] =>
  ORDERS.map((order) => ({ label: ORDER_NAMES[order], onSelect: () => session.arrange(order) }));

function windowMenu(session: StickiesSession): readonly MenuEntry[] {
  const sticky = session.sticky();
  const none = !sticky;
  return [
    {
      label: 'Float on Top',
      shortcut: '⌥⌘F',
      checked: sticky?.above === true,
      disabled: none,
      onSelect: () => session.change({ above: !sticky?.above }),
    },
    {
      label: 'Translucent Window',
      shortcut: '⌥⌘T',
      checked: sticky?.clear === true,
      disabled: none,
      onSelect: () => session.change({ clear: !sticky?.clear }),
    },
    {
      label: sticky?.rolled ? 'Expand' : 'Collapse',
      shortcut: '⌥⌘M',
      disabled: none,
      onSelect: () => session.roll(),
    },
  ];
}

/** The menu of a note, where it is pressed. */
export const stickyMenu = (session: StickiesSession): readonly MenuEntry[] => [
  { label: 'newSticky', shortcut: '⌘N', onSelect: () => void session.create() },
  RULE,
  { label: 'Color', submenu: paperMenu(session) },
  { label: 'Font', submenu: letterMenu(session) },
  {
    label: 'Checklist',
    shortcut: '⌥⌘L',
    onSelect: () => session.act(toggleKind('check')),
  },
  RULE,
  ...windowMenu(session),
  { label: 'Arrange By', submenu: orderMenu(session) },
  RULE,
  { label: 'Export Text…', onSelect: () => void session.exportText() },
  { label: 'Delete Note', destructive: true, onSelect: () => void session.close() },
];

export function stickiesMenus(session: StickiesSession): readonly BarMenu[] {
  const { active } = session.view.state();
  const writer = active === null ? undefined : session.writer(active);
  const { canUndo = false, canRedo = false } = writer?.state() ?? {};
  const sticky = session.sticky();
  const some = session.library.stickies.length > 0;
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        { label: 'newSticky', shortcut: '⌘N', onSelect: () => void session.create() },
        { label: 'Show All Notes', onSelect: () => session.show() },
        RULE,
        { label: 'Import Text…', onSelect: () => void session.importTexts() },
        {
          label: 'Export Text…',
          shortcut: '⇧⌘S',
          disabled: !sticky,
          onSelect: () => void session.exportText(),
        },
        ...(session.host.print
          ? [
              RULE,
              {
                label: 'Print…',
                shortcut: '⌘P',
                disabled: !sticky,
                onSelect: () => session.print(),
              },
            ]
          : []),
        ...(session.host.toNotes
          ? [
              {
                label: 'Export All to Notes…',
                disabled: !some,
                onSelect: () => void session.exportToNotes(),
              },
            ]
          : []),
        RULE,
        {
          label: 'Delete Note',
          destructive: true,
          disabled: !sticky,
          onSelect: () => void session.close(),
        },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        { label: 'Undo', shortcut: '⌘Z', disabled: !canUndo, onSelect: () => writer?.undo() },
        { label: 'Redo', shortcut: '⇧⌘Z', disabled: !canRedo, onSelect: () => writer?.redo() },
      ],
    },
    { id: 'font', label: 'Font', items: letterMenu(session) },
    { id: 'color', label: 'Color', items: paperMenu(session) },
    {
      id: 'view',
      label: 'View',
      items: [
        ...windowMenu(session),
        RULE,
        { label: 'Collapse All', disabled: !some, onSelect: () => session.rollAll(true) },
        { label: 'Expand All', disabled: !some, onSelect: () => session.rollAll(false) },
        { label: 'Arrange By', disabled: !some, submenu: orderMenu(session) },
        RULE,
        { label: 'Use as Default', disabled: !sticky, onSelect: () => session.likeThis() },
      ],
    },
  ];
}
