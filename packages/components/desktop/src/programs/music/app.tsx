/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { colorToken, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Row, Stack } from '@kgx/ui';
import { useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { MusicAccountsModal } from './accounts-modal.js';
import { MusicEqModal, MusicQueueDrawer } from './eq-queue.js';
import { MusicLyricsView } from './lyrics-view.js';
import { MusicMiniPlayer } from './miniplayer.js';
import type { MusicSession } from './session.js';
import { MUSIC_SIDEBAR_WIDTH, MusicSidebar } from './sidebar.js';
import { MusicTransportBar } from './transport.js';
import { MusicMainStage } from './views.js';

function handleKeys(session: MusicSession, event: HostKeyEvent): boolean {
  const st = session.state.state();
  if (event.key === 'Escape') {
    if (st.accountsOpen) {
      session.setAccountsOpen(false);
      return true;
    }
    if (st.eqOpen) {
      session.setEqOpen(false);
      return true;
    }
    if (st.lyricsMode === 'full') {
      session.setLyricsMode('off');
      return true;
    }
    return false;
  }
  if (event.key === ' ' && !event.metaKey && !event.ctrlKey && !event.altKey) {
    void session.togglePlayPause();
    return true;
  }
  if (!(event.metaKey || event.ctrlKey)) return false;
  const k = event.key.toLowerCase();
  if (k === 'arrowright') void session.next();
  else if (k === 'arrowleft') void session.previous();
  else if (k === ',' && !event.shiftKey) session.setAccountsOpen(true);
  else if (k === 'l' && event.shiftKey) session.toggleLyrics();
  else if (k === 'u' && event.shiftKey) session.toggleQueue();
  else if (k === 'm' && event.shiftKey) session.toggleMiniPlayer();
  else if (k === 'e' && event.altKey) session.setEqOpen(!st.eqOpen);
  else if (k === 'r' && !event.shiftKey) void session.refresh();
  else return false;
  return true;
}

/**
 * YuzuOS Music: macOS Apple Music parity in Liquid Glass with default `rsnra.link` catalog &
 * My Wave, native `librespot` Spotify Connect, Hi-Res Local FLAC/ALAC, OpenSubsonic/Jellyfin,
 * YouTube Music, SoundCloud/Bandcamp, Radio Browser, 10-band EQ, and animated karaoke lyrics.
 */
export function MusicApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: MusicSession;
}): React.ReactElement {
  const state = React.useSyncExternalStore(
    session.state.subscribe,
    session.state.state,
    session.state.state,
  );
  useBackdrop(window, state.miniPlayer ? 0 : MUSIC_SIDEBAR_WIDTH);

  if (state.miniPlayer) {
    return (
      <Box
        dataKind="music"
        onKeyDown={(e) => {
          if (handleKeys(session, e)) e.preventDefault();
        }}
        style={{ layout: { width: pct(100), height: pct(100) } }}
      >
        <MusicMiniPlayer window={window} session={session} state={state} />
      </Box>
    );
  }

  return (
    <Box
      dataKind="music"
      onKeyDown={(e) => {
        if (handleKeys(session, e)) e.preventDefault();
      }}
      style={{
        layout: { position: 'relative', width: pct(100), height: pct(100), overflow: 'hidden' },
        material: new SolidMaterial(colorToken('surface')),
      }}
    >
      <Row gapPx={0} align="stretch" style={{ layout: { width: pct(100), height: pct(100) } }}>
        <MusicSidebar window={window} session={session} state={state} />
        <Stack
          gapPx={0}
          style={{
            layout: {
              position: 'relative',
              flexGrow: 1,
              minWidth: px(0),
              height: pct(100),
            },
          }}
        >
          <MusicTransportBar window={window} session={session} state={state} />
          <Row
            gapPx={0}
            align="stretch"
            style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
          >
            <MusicMainStage session={session} state={state} />
            {state.lyricsMode === 'split' && <MusicLyricsView session={session} state={state} />}
            <MusicQueueDrawer session={session} state={state} />
          </Row>
        </Stack>
      </Row>
      {state.lyricsMode === 'full' && <MusicLyricsView session={session} state={state} />}
      <MusicEqModal session={session} state={state} />
      <MusicAccountsModal session={session} state={state} />
    </Box>
  );
}
