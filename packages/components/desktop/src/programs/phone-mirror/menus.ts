/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { PhoneMirrorSession } from './session.js';
import { MIRROR_TRANSPORTS, TRANSPORT_LABELS } from './types.js';

/** Native Menu Bar entries for Phone Mirror. */
export function phoneMirrorMenus(session: PhoneMirrorSession): readonly BarMenu[] {
  const st = session.state();
  const streaming = st.phase === 'streaming';
  const browser = st.browserMode === true;
  return [
    {
      id: 'file',
      label: 'Device',
      items: [
        {
          label: 'mirrorScan',
          shortcut: '⌘R',
          disabled: browser,
          onSelect: () => void session.scan(),
        },
        {
          label: streaming ? 'mirrorDisconnect' : 'mirrorConnect',
          disabled: browser,
          onSelect: () => void (streaming ? session.disconnect() : session.connect()),
        },
        'separator',
        {
          label: 'mirrorSettings',
          shortcut: '⌘,',
          disabled: browser,
          onSelect: () => session.setSettingsOpen(true),
        },
      ],
    },
    {
      id: 'controls',
      label: 'Controls',
      items: [
        {
          label: 'mirrorHome',
          shortcut: '⌘1',
          disabled: !streaming,
          onSelect: () => void session.hardware('home'),
        },
        {
          label: 'mirrorSwitcher',
          shortcut: '⌘2',
          disabled: !streaming,
          onSelect: () => void session.hardware('app-switcher'),
        },
        {
          label: 'mirrorSpotlight',
          shortcut: '⌘3',
          disabled: !streaming,
          onSelect: () => void session.hardware('spotlight'),
        },
        'separator',
        {
          label: 'mirrorLockWake',
          shortcut: '⌘L',
          disabled: !streaming,
          onSelect: () => void session.hardware('lock'),
        },
        {
          label: 'mirrorRotate',
          shortcut: '⇧⌘R',
          disabled: !streaming,
          onSelect: () => void session.toggleOrientation(),
        },
        {
          label: st.audioMuted ? 'mirrorUnmute' : 'mirrorMute',
          shortcut: '⌘M',
          disabled: browser,
          onSelect: () => void session.toggleMute(),
        },
      ],
    },
    {
      id: 'transport',
      label: 'mirrorTransport',
      items: MIRROR_TRANSPORTS.map((mode) => ({
        label: TRANSPORT_LABELS[mode],
        checked: st.requestedMode === mode,
        disabled: browser,
        onSelect: () => void session.setTransport(mode),
      })),
    },
  ];
}
