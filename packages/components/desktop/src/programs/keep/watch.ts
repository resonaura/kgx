/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface WatchOptions {
  /** Does what fell into the time after `from` and until `to`. When it fails, that time comes again. */
  readonly look: (from: number, to: number) => void | Promise<void>;
  readonly onError?: ((error: unknown) => void) | undefined;
  readonly everyMs?: number | undefined;
  readonly now?: (() => number) | undefined;
}

/** Looks at the clock. After a sleep it looks at all of the time that was missed. */
export function watchClock({
  look,
  onError,
  everyMs = 15_000,
  now = Date.now,
}: WatchOptions): () => void {
  let before = now();
  let busy = false;
  const turn = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    try {
      const until = now();
      // A clock that was set back does not ring the same again.
      if (until <= before) return;
      await look(before, until);
      before = until;
    } catch (error) {
      onError?.(error);
    } finally {
      busy = false;
    }
  };
  const isHidden = (): boolean => typeof document !== 'undefined' && document.hidden;
  let timer: ReturnType<typeof setInterval> | null = null;
  const start = (): void => {
    if (timer === null && !isHidden()) timer = setInterval(() => void turn(), everyMs);
  };
  const stop = (): void => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const onVisibility = (): void => {
    if (isHidden()) return stop();
    void turn();
    start();
  };
  start();
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function')
    document.addEventListener('visibilitychange', onVisibility);
  return () => {
    stop();
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function')
      document.removeEventListener('visibilitychange', onVisibility);
  };
}
