/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { CastPort } from '../../cast/session.js';
import {
  MusicApp,
  MusicSession,
  WebMusicBackend,
  type NowPlayingBridge,
} from '../../programs/music/index.js';
import { useShell } from '../../view/context.js';
import { useProgramWindow, type Props } from '../window.js';

let sharedMusicSession: MusicSession | null = null;

/** Shared Browser Testbench `MusicSession` with live `rsnra.link` + offline karaoke fallback. */
export function testbenchMusicSession(
  host: { readonly nowPlaying?: NowPlayingBridge; readonly cast?: CastPort } = {},
): MusicSession {
  if (!sharedMusicSession) {
    sharedMusicSession = new MusicSession(new WebMusicBackend(), host);
  }
  return sharedMusicSession;
}

export const MusicView = React.memo(function MusicView({
  session,
  ...props
}: Props & { readonly session?: MusicSession }): React.ReactElement {
  const shell = useShell();
  const active = React.useMemo(
    () =>
      session ??
      testbenchMusicSession(props.system.ports.cast ? { cast: props.system.ports.cast } : {}),
    [session, props.system.ports.cast],
  );

  React.useEffect(() => {
    const sync = () => {
      const st = active.state.state();
      if (!st.currentTrack) return;
      shell.controls.setExternalNowPlaying(
        {
          playing: st.playing,
          title: st.currentTrack.title,
          artist: st.currentTrack.artist,
          ...(st.currentTrack.album ? { album: st.currentTrack.album } : {}),
          ...(st.currentTrack.artworkUrl ? { artworkUrl: st.currentTrack.artworkUrl } : {}),
          source: st.currentTrack.source,
          appId: 'music',
        },
        {
          togglePlayPause: () => void active.togglePlayPause(),
          next: () => void active.next(),
          previous: () => void active.previous(),
        },
      );
    };
    sync();
    return active.state.subscribe(sync);
  }, [active, shell]);

  return <MusicApp window={useProgramWindow(props)} session={active} />;
});
