/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MusicSession } from './session.js';

export function musicMenus(session: MusicSession): readonly BarMenu[] {
  const st = session.state.state();
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: 'New Playlist',
          shortcut: '⌘N',
          onSelect: () =>
            void session.createPlaylist(`Playlist ${st.catalog.playlists.length + 1}`),
        },
        {
          label: 'Refresh Catalog',
          shortcut: '⌘R',
          onSelect: () => void session.refresh(),
        },
        'separator',
        {
          label: 'Accounts & Sources…',
          shortcut: '⌘,',
          onSelect: () => session.setAccountsOpen(true),
        },
      ],
    },
    {
      id: 'controls',
      label: 'Controls',
      items: [
        {
          label: st.playing ? 'Pause' : 'Play',
          shortcut: 'Space',
          onSelect: () => void session.togglePlayPause(),
        },
        {
          label: 'Next',
          shortcut: '⌘→',
          onSelect: () => void session.next(),
        },
        {
          label: 'Previous',
          shortcut: '⌘←',
          onSelect: () => void session.previous(),
        },
        'separator',
        {
          label: st.shuffle ? 'Shuffle: On' : 'Shuffle: Off',
          onSelect: () => session.toggleShuffle(),
        },
        {
          label: `Repeat: ${st.repeat}`,
          onSelect: () => session.cycleRepeat(),
        },
        'separator',
        {
          label: 'Start My Wave (rsnra.link)',
          onSelect: () => void session.startMyWave(),
        },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        {
          label: st.lyricsMode === 'off' ? 'Show Synced Lyrics' : 'Hide Synced Lyrics',
          shortcut: '⇧⌘L',
          onSelect: () => session.toggleLyrics(),
        },
        {
          label: st.queueOpen ? 'Hide Playing Next' : 'Show Playing Next',
          shortcut: '⇧⌘U',
          onSelect: () => session.toggleQueue(),
        },
        {
          label: st.miniPlayer ? 'Exit MiniPlayer' : 'Switch to MiniPlayer',
          shortcut: '⇧⌘M',
          onSelect: () => session.toggleMiniPlayer(),
        },
        'separator',
        {
          label: 'Equalizer & Audio Engine…',
          shortcut: '⌥⌘E',
          onSelect: () => session.setEqOpen(true),
        },
      ],
    },
  ];
}
