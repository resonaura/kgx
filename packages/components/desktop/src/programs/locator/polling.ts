/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Adaptive polling hygiene for Locator to prevent Apple Find My rate-limiting. */
export const LOCATOR_ACTIVE_POLL_MS = 55_000;
export const LOCATOR_BACKGROUND_POLL_MS = 12 * 60_000;
export const LOCATOR_MANUAL_COOLDOWN_MS = 15_000;

export interface AdaptivePollController {
  setVisible(visible: boolean): void;
  canManualRefresh(now?: number): boolean;
  recordRefresh(now?: number): void;
  dispose(): void;
}

function unrefTimer(handle: unknown): void {
  if (typeof handle === 'object' && handle !== null && 'unref' in handle) {
    const fn = (handle as { readonly unref?: unknown }).unref;
    if (typeof fn === 'function') fn.call(handle);
  }
}

export function createAdaptivePoller(
  onPoll: () => void,
  nowFn: () => number = Date.now,
): AdaptivePollController {
  let visible = true;
  let lastRefreshAt = 0;
  let timer: ReturnType<typeof setInterval> | undefined;

  const arm = (): void => {
    if (timer !== undefined) clearInterval(timer);
    const intervalMs = visible ? LOCATOR_ACTIVE_POLL_MS : LOCATOR_BACKGROUND_POLL_MS;
    timer = setInterval(onPoll, intervalMs);
    unrefTimer(timer);
  };

  arm();

  return {
    setVisible(next) {
      if (next === visible) return;
      visible = next;
      arm();
      if (visible && nowFn() - lastRefreshAt >= LOCATOR_MANUAL_COOLDOWN_MS) {
        onPoll();
      }
    },
    canManualRefresh(now = nowFn()) {
      return now - lastRefreshAt >= LOCATOR_MANUAL_COOLDOWN_MS;
    },
    recordRefresh(now = nowFn()) {
      lastRefreshAt = now;
    },
    dispose() {
      if (timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    },
  };
}
