/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MoviesSession } from './session.js';

/** Native Menu Bar entries for Movies. */
export function moviesMenus(session: MoviesSession): readonly BarMenu[] {
  const st = session.get();
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        { label: 'moviesWatchNow', shortcut: '⌘1', onSelect: () => session.setTab('home') },
        { label: 'moviesLibrary', shortcut: '⌘2', onSelect: () => session.setTab('library') },
        { label: 'moviesDiscover', shortcut: '⌘3', onSelect: () => session.setTab('discover') },
        { label: 'moviesSearch', shortcut: '⌘F', onSelect: () => session.setTab('search') },
        'separator',
        { label: 'moviesRefresh', shortcut: '⌘R', onSelect: () => void session.refresh() },
      ],
    },
    {
      id: 'playback',
      label: 'Playback',
      items: [
        {
          label: st.playback?.playing ? 'Pause' : 'Play',
          shortcut: 'Space',
          disabled: !st.playback,
          onSelect: () => session.togglePlayPause(),
        },
        {
          label: st.playback?.muted ? 'Unmute' : 'Mute',
          shortcut: '⌘M',
          disabled: !st.playback,
          onSelect: () => session.toggleMute(),
        },
      ],
    },
    {
      id: 'sources',
      label: 'moviesSources',
      items: [
        {
          label: 'moviesSettings',
          shortcut: '⌘,',
          onSelect: () => session.setSettingsOpen(true),
        },
        {
          label: 'moviesConnectSources',
          onSelect: () => session.setAccountsOpen(true),
        },
      ],
    },
  ];
}
