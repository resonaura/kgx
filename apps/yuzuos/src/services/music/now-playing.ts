/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopShell } from '@kgx/desktop';
import { createUnixRpcClient, yuzuRuntimeSocket } from '../continuity/ipc.js';

interface PlaybackStateWire {
  readonly playing?: boolean;
  readonly currentTrack?: {
    readonly title?: string;
    readonly artist?: string;
    readonly album?: string;
    readonly artworkUrl?: string;
    readonly source?: string;
  } | null;
}

/**
 * Bridges live `yuzu-musicd` playback state (`$XDG_RUNTIME_DIR/yuzu/musicd.sock`) into YuzuOS
 * Control Center "Now Playing" and the Lock Screen media pill, with bidirectional transport
 * controls (`playback.toggle`, `playback.next`, `playback.previous`).
 */
export function attachMusicNowPlaying(
  shell: DesktopShell,
  env: NodeJS.ProcessEnv = process.env,
  report: (message: string) => void = () => undefined,
): () => void {
  const socketPath = yuzuRuntimeSocket('musicd.sock', 'YUZU_MUSICD_SOCKET', env);
  const rpc = createUnixRpcClient({ socketPath, defaultTimeoutMs: 6000, report });

  const handlers = {
    togglePlayPause: () => void rpc.call('playback.toggle', {}).catch(() => undefined),
    next: () => void rpc.call('playback.next', {}).catch(() => undefined),
    previous: () => void rpc.call('playback.previous', {}).catch(() => undefined),
  };

  let release: (() => void) | null = null;
  const apply = (state: PlaybackStateWire | undefined): void => {
    const tr = state?.currentTrack;
    if (!tr || !tr.title) return;
    release = shell.controls.setExternalNowPlaying(
      {
        playing: state.playing === true,
        title: tr.title,
        artist: tr.artist ?? '',
        ...(tr.album ? { album: tr.album } : {}),
        ...(tr.artworkUrl ? { artworkUrl: tr.artworkUrl } : {}),
        ...(tr.source ? { source: tr.source } : {}),
        appId: 'music',
      },
      handlers,
    );
  };

  void rpc
    .call<{ readonly playback?: PlaybackStateWire }>('status', {}, 2500)
    .then((res) => apply(res.playback))
    .catch(() => undefined);

  const unsub = rpc.subscribe((ev) => {
    if (ev.event === 'playback.state' && ev.state && typeof ev.state === 'object') {
      apply(ev.state as PlaybackStateWire);
    }
  });

  return () => {
    unsub();
    release?.();
  };
}
