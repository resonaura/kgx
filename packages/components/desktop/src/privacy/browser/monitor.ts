/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import {
  RECENT_ACTIVITY_WINDOW_MS,
  type MediaPrivacyRecentEntry,
  type MediaPrivacySession,
  type MediaPrivacyState,
  type MediaStreamKind,
} from '../media-types.js';
import type { MediaPrivacyPort, PrivacyPort } from '../ports.js';
import type { TccService } from '../types.js';

export interface BrowserMediaMonitorOptions {
  readonly privacy?: PrivacyPort;
  readonly recentWindowMs?: number;
  readonly onStreamChange?: (
    kind: MediaStreamKind,
    client: string,
    stream: MediaStream | null,
  ) => void;
}

export interface BrowserMediaMonitorHandle {
  readonly port: MediaPrivacyPort;
  /** Live WebRTC MediaStream for a given kind/client (null for simulated streams). */
  readonly getMediaStream: (kind: MediaStreamKind, client?: string) => MediaStream | null;
  /** Immediately stops all active streams matching a revoked TCC service/client. */
  readonly revokeClientService: (service: TccService, client: string) => void;
  readonly dispose: () => void;
}

function serviceOfKind(kind: MediaStreamKind): TccService {
  if (kind === 'camera') return 'camera';
  if (kind === 'microphone') return 'microphone';
  if (kind === 'system-audio') return 'system-audio-only';
  return 'screen-recording';
}

/**
 * Browser Testbench `MediaPrivacyMonitor`:
 * - Tracks real WebRTC `getUserMedia` / `getDisplayMedia` streams AND simulated testbench sessions
 * - Maintains the macOS 60-second Recent Activity Buffer with automatic pruning
 * - Enforces TCC decisions and immediately tears down tracks on revocation
 */
export function createBrowserMediaPrivacyMonitor(
  options: BrowserMediaMonitorOptions = {},
): BrowserMediaMonitorHandle {
  const { privacy, recentWindowMs = RECENT_ACTIVITY_WINDOW_MS, onStreamChange } = options;
  const state = createValue<MediaPrivacyState>({
    active: [],
    recent: [],
    cameraAvailable: true,
  });

  const liveStreams = new Map<string, MediaStream>();
  let seq = 0;
  let pruneTimer: ReturnType<typeof setTimeout> | null = null;

  const schedulePrune = (): void => {
    if (pruneTimer !== null) {
      clearTimeout(pruneTimer);
      pruneTimer = null;
    }
    const { recent } = state.state();
    if (recent.length === 0) return;
    const now = Date.now();
    const earliest = Math.min(...recent.map((entry) => entry.endedAt));
    const delay = Math.max(50, earliest + recentWindowMs - now + 20);
    pruneTimer = setTimeout(() => {
      const cutoff = Date.now() - recentWindowMs;
      state.set((prev) => ({
        ...prev,
        recent: prev.recent.filter((entry) => entry.endedAt > cutoff),
      }));
      schedulePrune();
    }, delay);
  };

  const stopSession = (sessionId: string): void => {
    const existing = state.state().active.find((s) => s.id === sessionId);
    if (!existing) return;
    const stream = liveStreams.get(sessionId);
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      liveStreams.delete(sessionId);
      onStreamChange?.(existing.kind, existing.client, null);
    }
    const endedAt = Date.now();
    const recentEntry: MediaPrivacyRecentEntry = {
      id: `${existing.id}-recent`,
      kind: existing.kind,
      client: existing.client,
      appName: existing.appName,
      endedAt,
    };
    state.set((prev) => ({
      ...prev,
      active: prev.active.filter((s) => s.id !== sessionId),
      recent: [
        recentEntry,
        ...prev.recent.filter((r) => !(r.client === existing.client && r.kind === existing.kind)),
      ].slice(0, 12),
    }));
    schedulePrune();
  };

  const startStream: NonNullable<MediaPrivacyPort['startStream']> = async (spec) => {
    // Enforce TCC gate if configured.
    if (privacy) {
      const svc = serviceOfKind(spec.kind);
      const outcome = await privacy.request({
        service: svc,
        client: spec.client,
        clientType: 'bundle_id',
        appName: spec.appName,
      });
      if (outcome.authValue !== 'allowed' && outcome.authValue !== 'limited') {
        return null;
      }
    }

    let mediaStream: MediaStream | null = null;
    let source: MediaPrivacySession['source'] = spec.real ? 'browser' : 'simulated';

    if (spec.real && typeof navigator !== 'undefined' && navigator.mediaDevices) {
      try {
        if (spec.kind === 'camera') {
          mediaStream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
        } else if (spec.kind === 'microphone') {
          mediaStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            },
            video: false,
          });
        } else if (spec.kind === 'screen' && navigator.mediaDevices.getDisplayMedia) {
          mediaStream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: false,
          });
        }
      } catch {
        // Fallback gracefully to simulated stream in headless browsers or when user declines device picker.
        mediaStream = null;
        source = 'simulated';
      }
    }

    seq += 1;
    const id = `media-session-${seq}`;
    const deviceName =
      mediaStream?.getTracks()[0]?.label ||
      spec.deviceName ||
      (spec.kind === 'camera'
        ? 'Built-in Camera'
        : spec.kind === 'microphone'
          ? 'Built-in Microphone'
          : 'Primary Display');

    const session: MediaPrivacySession = {
      id,
      kind: spec.kind,
      client: spec.client,
      appName: spec.appName,
      deviceName,
      startedAt: Date.now(),
      source,
    };

    if (mediaStream) {
      liveStreams.set(id, mediaStream);
      for (const track of mediaStream.getTracks()) {
        track.addEventListener('ended', () => stopSession(id), { once: true });
      }
      onStreamChange?.(spec.kind, spec.client, mediaStream);
    }

    state.set((prev) => ({
      ...prev,
      active: [...prev.active, session],
      recent: prev.recent.filter((r) => !(r.client === spec.client && r.kind === spec.kind)),
    }));
    return id;
  };

  const revokeClientService = (service: TccService, client: string): void => {
    const matchKind = (kind: MediaStreamKind): boolean => {
      if (service === 'camera') return kind === 'camera';
      if (service === 'microphone') return kind === 'microphone';
      if (service === 'screen-recording') return kind === 'screen' || kind === 'system-audio';
      if (service === 'system-audio-only') return kind === 'system-audio';
      return false;
    };
    for (const session of state.state().active) {
      if (session.client === client && matchKind(session.kind)) {
        stopSession(session.id);
      }
    }
  };

  const getMediaStream = (kind: MediaStreamKind, client?: string): MediaStream | null => {
    for (const session of state.state().active) {
      if (session.kind !== kind) continue;
      if (client !== undefined && session.client !== client) continue;
      const stream = liveStreams.get(session.id);
      if (stream) return stream;
    }
    return null;
  };

  const clearRecent = (): void => {
    if (pruneTimer !== null) {
      clearTimeout(pruneTimer);
      pruneTimer = null;
    }
    state.set((prev) => ({ ...prev, recent: [] }));
  };

  const dispose = (): void => {
    if (pruneTimer !== null) {
      clearTimeout(pruneTimer);
      pruneTimer = null;
    }
    for (const stream of liveStreams.values()) {
      for (const track of stream.getTracks()) track.stop();
    }
    liveStreams.clear();
  };

  return {
    port: {
      state: state.state,
      subscribe: state.subscribe,
      stopSession,
      startStream,
      clearRecent,
    },
    getMediaStream,
    revokeClientService,
    dispose,
  };
}
