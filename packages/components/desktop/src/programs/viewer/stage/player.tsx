/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { MediaControlBar } from '@kgx/shell';
import type { ViewerSession, ViewerState } from '../session.js';

/**
 * Compact system-wide media bar shared by `Viewer` (`Preview`) and `Photos` (via `ViewerStage`).
 * Delegates directly to `@kgx/shell`'s `MediaControlBar` so video playback across the OS reuses
 * the live animated `VolumeIcon`, Liquid Glass vibrancy chrome, and playback settings popover.
 */
export function Player({
  session,
  state,
  width,
  seek,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
  readonly width: number;
  readonly seek: (time: number) => void;
}) {
  return (
    <MediaControlBar
      mode="compact"
      width={width}
      visible
      state={{
        playing: state.playing,
        time: state.time,
        duration: state.duration,
        rate: state.rate,
        volume: state.volume,
        muted: state.muted,
        loop: state.loop,
      }}
      callbacks={{
        onPlayPause: () => session.set({ playing: !state.playing }),
        onSeek: seek,
        onVolumeChange: (value) => session.set({ volume: value, muted: false }),
        onMuteToggle: () => session.set({ muted: !state.muted }),
        onRateChange: (rate) => session.set({ rate }),
        onLoopToggle: () => session.set({ loop: !state.loop }),
      }}
    />
  );
}
