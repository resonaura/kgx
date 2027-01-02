/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DevReloadEvent } from '../../server/dev.js';

export interface DevClientState {
  readonly connected: boolean;
  readonly serverUrl: string | null;
  readonly lastEvent: DevReloadEvent | null;
  readonly reloadCount: number;
}

export interface DevHotClient {
  readonly state: () => DevClientState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly requestReloadUi: () => Promise<void>;
  readonly requestRestartHost: () => Promise<void>;
  readonly dispose: () => void;
}

/**
 * Connects the native YuzuOS Desktop Stand to the selective Dev Server SSE channel
 * (`/__yuzu_dev/events`) so atomic `program` and `shell-ui` patches apply live in-process
 * without ever closing or rebooting the native GPU window.
 */
export function createDevHotClient(options: {
  readonly serverUrl?: string;
  readonly onPatch: (event: DevReloadEvent) => Promise<void> | void;
}): DevHotClient {
  const serverUrl = options.serverUrl?.trim() || null;
  let current: DevClientState = {
    connected: false,
    serverUrl,
    lastEvent: null,
    reloadCount: 0,
  };
  const listeners = new Set<() => void>();
  let disposed = false;
  let abort: AbortController | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

  const emit = (next: DevClientState): void => {
    current = next;
    for (const fn of Array.from(listeners)) fn();
  };

  const connect = async (): Promise<void> => {
    if (!serverUrl || disposed) return;
    abort = new AbortController();
    try {
      const res = await fetch(`${serverUrl}/__yuzu_dev/events`, {
        headers: { Accept: 'text/event-stream' },
        signal: abort.signal,
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      emit({ ...current, connected: true });
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done || disposed) break;
        buf += decoder.decode(value, { stream: true });
        for (;;) {
          const idx = buf.indexOf('\n\n');
          if (idx < 0) break;
          const block = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const dataLine = block
            .split('\n')
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim())
            .join('\n');
          if (!dataLine) continue;
          try {
            const event = JSON.parse(dataLine) as DevReloadEvent;
            emit({
              ...current,
              lastEvent: event,
              reloadCount: current.reloadCount + 1,
            });
            await options.onPatch(event);
          } catch (err) {
            console.error('[yuzu-dev] failed applying atomic patch:', err);
          }
        }
      }
    } catch {
      if (disposed) return;
    } finally {
      if (!disposed) {
        emit({ ...current, connected: false });
        reconnectTimer = setTimeout(() => void connect(), 1500);
      }
    }
  };

  if (serverUrl) void connect();

  const post = async (path: string): Promise<void> => {
    if (!serverUrl) return;
    try {
      await fetch(`${serverUrl}${path}`, { method: 'POST' });
    } catch {
      // Dev server unavailable.
    }
  };

  return {
    state: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    requestReloadUi: () => post('/__yuzu_dev/reload-ui'),
    requestRestartHost: () => post('/__yuzu_dev/restart-host'),
    dispose() {
      disposed = true;
      if (reconnectTimer !== undefined) clearTimeout(reconnectTimer);
      abort?.abort();
      listeners.clear();
    },
  };
}
