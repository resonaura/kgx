/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import type { Message } from '../../locale/i18n.js';
import type { OpticSource } from '../../core/optics/port.js';
import { TINTS } from './model/filters.js';
import type { Shot } from './model/keep.js';
import { TINT_NAMES } from './names.js';
import type { MagnifierSession } from './session.js';

const RULE = 'separator' as const;
/** The bar has words for what is ours; a camera is called as it calls itself. */
const nameOf = ({ kind, name }: OpticSource): Message | string =>
  kind === 'screen' ? 'Screen Region' : kind === 'desk' ? 'Desk View' : (name ?? 'Camera');

/** What can be done with a picture that was taken. */
export function shotMenu(session: MagnifierSession, shot: Shot): readonly MenuEntry[] {
  const { beside, shot: open } = session.view.state();
  return [
    { label: 'Show Snapshot', onSelect: () => session.open(shot) },
    {
      label: beside === shot.path ? 'Stop Comparing' : 'Compare',
      disabled: open === shot.path || session.size() === null,
      onSelect: () => session.compare(shot),
    },
    { label: 'Mark Up in Viewer', onSelect: () => session.host.files.open(shot.path) },
    RULE,
    { label: 'Remove from Magnifier', onSelect: () => session.forget(shot.path) },
  ];
}

export function magnifierMenus(session: MagnifierSession): readonly BarMenu[] {
  const { sources, open } = session.optics.state();
  const { sidebar, drawer, follow, filters, shots } = session.look.state();
  const { aim, shot } = session.view.state();
  const { phase, paragraphs, spoken } = session.reader.state.state();
  const here = session.size() !== null;
  const zoom = (by: number) => () => session.zoom(session.view.state().aim.zoom * by);
  const chosen = shots.find(({ path }) => path === shot);
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: 'Take Snapshot',
          shortcut: '⌘S',
          disabled: !here,
          onSelect: () => session.take(),
        },
        RULE,
        {
          label: 'Mark Up in Viewer',
          shortcut: '⌘E',
          disabled: !chosen,
          onSelect: () => chosen && session.host.files.open(chosen.path),
        },
        {
          label: 'Remove from Magnifier',
          disabled: !chosen,
          onSelect: () => chosen && session.forget(chosen.path),
        },
      ],
    },
    {
      id: 'camera',
      label: 'Camera',
      items: [
        ...sources.map((one) => ({
          label: nameOf(one),
          checked: shot === null && one.id === open,
          onSelect: () => session.choose(one.id),
        })),
        ...(session.optics.pointer
          ? [
              RULE,
              {
                label: 'Follow the Pointer',
                checked: follow,
                onSelect: () => session.prefer({ follow: !follow }),
              },
            ]
          : []),
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        {
          label: sidebar ? 'Hide Sidebar' : 'Show Sidebar',
          shortcut: '⌃⌘S',
          onSelect: () => session.prefer({ sidebar: !sidebar }),
        },
        {
          label: drawer ? 'Hide Filters' : 'Show Filters',
          shortcut: '⌥⌘F',
          onSelect: () => session.prefer({ drawer: !drawer }),
        },
        RULE,
        { label: 'Zoom In', shortcut: '⌘+', disabled: !here, onSelect: zoom(1.25) },
        { label: 'Zoom Out', shortcut: '⌘-', disabled: !here, onSelect: zoom(0.8) },
        {
          label: 'Actual Size',
          shortcut: '⌘0',
          disabled: !here || aim.zoom === 1,
          onSelect: () => session.zoom(1),
        },
        RULE,
        {
          label: session.live ? 'Freeze Frame' : 'Live Picture',
          disabled: !here,
          onSelect: session.hold,
        },
        { label: 'Rotate Left', shortcut: '⌘L', disabled: !here, onSelect: () => session.turn(-1) },
        { label: 'Rotate Right', shortcut: '⌘R', disabled: !here, onSelect: () => session.turn(1) },
        RULE,
        {
          label: 'Color Filter',
          submenu: TINTS.map((tint) => ({
            label: TINT_NAMES[tint],
            checked: filters.tint === tint,
            onSelect: () => session.filter({ tint }),
          })),
        },
        {
          label: 'Invert Colors',
          checked: filters.invert,
          onSelect: () => session.filter({ invert: !filters.invert }),
        },
        {
          label: 'Grayscale',
          checked: filters.gray,
          onSelect: () => session.filter({ gray: !filters.gray }),
        },
        { label: 'Light', checked: session.lit, disabled: !here, onSelect: session.light },
      ],
    },
    {
      id: 'reader',
      label: 'Reader',
      items: [
        {
          label: phase === 'shut' ? 'Show Reader' : 'Hide Reader',
          shortcut: '⇧⌘R',
          disabled: phase === 'shut' && !here,
          onSelect: session.read,
        },
        {
          label: spoken ? 'Stop Reading' : 'Read Aloud',
          disabled: !session.host.speech || paragraphs.length === 0,
          onSelect: () => (spoken ? session.reader.hush() : void session.reader.aloud()),
        },
        {
          label: 'Copy Text',
          shortcut: '⇧⌘C',
          disabled: paragraphs.length === 0,
          onSelect: () => session.host.copy(session.reader.text),
        },
      ],
    },
  ];
}
