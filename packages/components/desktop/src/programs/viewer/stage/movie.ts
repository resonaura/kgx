/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { NativeMovie } from '../../media/types.js';
import type { ViewerSession, ViewerState } from '../session.js';
import { gradeImagePixels } from '../image-ops.js';
import { isGraded } from '../presets.js';

function present(
  canvas: unknown,
  movie: NativeMovie,
  pixels: Uint8Array,
  state: ViewerState,
): void {
  if (
    !canvas ||
    typeof canvas !== 'object' ||
    !('presentPixels' in canvas) ||
    typeof canvas.presentPixels !== 'function'
  )
    throw new Error('Video output is unavailable.');
  const { width, height } = movie;
  if (isGraded(state.photoEdit)) {
    const frame = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength);
    const graded = gradeImagePixels(frame, width, height, state.photoEdit);
    pixels.set(graded.pixels);
  }
  canvas.presentPixels(width, height, pixels);
}

/** Keep the file open across seeks. One decoder owns the canvas until its effect is cancelled. */
export function useMovie(
  session: ViewerSession,
  state: ViewerState,
  ref: React.RefObject<unknown>,
) {
  const open = session.currentBridge.openMovie;
  const source =
    open && state.kind === 'video' && !state.error ? (state.moviePath ?? state.videoBytes) : null;
  const [loaded, setLoaded] = React.useState<{
    source: string | Uint8Array;
    movie: NativeMovie;
  } | null>(null);
  const [revision, seek] = React.useReducer((n: number) => n + 1, 0);
  const movie = loaded?.source === source ? loaded?.movie : undefined;
  const fail = React.useCallback(
    (err: unknown) => {
      session.set({ playing: false, error: err instanceof Error ? err.message : String(err) });
    },
    [session],
  );

  React.useEffect(() => {
    if (!open || !source) return;
    const control = new AbortController();
    const pending = open(source, control.signal);
    void pending.then(
      (ready) => {
        if (control.signal.aborted) return;
        setLoaded({ source, movie: ready });
        session.set({
          duration: ready.duration,
          videoSize: { width: ready.width, height: ready.height },
        });
      },
      (err) => {
        if (!control.signal.aborted) fail(err);
      },
    );
    return () => {
      control.abort();
      setLoaded(null);
      void pending.then(
        (ready) => ready.close().catch((err) => console.error('Movie cleanup', err)),
        () => undefined,
      );
    };
  }, [open, source, session, fail]);

  const { playing, rate, volume, muted, photoEdit } = state;
  React.useEffect(() => {
    if (!movie) return;
    const control = new AbortController();
    const { signal } = control;
    const start = session.state().time;
    let time =
      playing && start >= movie.duration ? 0 : Math.min(start, Math.max(0, movie.duration - 0.06));
    let last = -Infinity;
    const run = async (): Promise<void> => {
      do {
        await movie.render({
          time,
          playing,
          rate,
          volume: muted ? 0 : volume,
          signal,
          frame: (pixels, at) => {
            if (signal.aborted) return;
            present(ref.current, movie, pixels, session.state());
            if (playing && (at - last >= 0.12 || at < last)) {
              last = at;
              session.set({ time: Math.min(movie.duration, at) });
            }
          },
        });
        if (signal.aborted || !playing) return;
        time = 0;
      } while (session.state().loop);
      session.set({ playing: false, time: movie.duration });
    };
    // A scrub can deliver many positions before a single frame can be decoded.
    const timer = setTimeout(
      () => {
        void run().catch((err) => {
          if (!signal.aborted) fail(err);
        });
      },
      revision === 0 ? 0 : 55,
    );
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [
    movie,
    playing,
    rate,
    volume,
    muted,
    revision,
    session,
    ref,
    fail,
    playing ? null : photoEdit,
  ]);
  return { native: Boolean(source), seek };
}
