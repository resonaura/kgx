/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import type { AudioFxPort, CameraFxPort, MediaPrivacyPort, PrivacyPort } from '../ports.js';
import type { PrivacyCategoryId, TccService } from '../types.js';
import { createBrowserAudioFxPort } from './audiofx.js';
import { createBrowserCameraFxPort } from './camfx.js';
import { createBrowserMediaPrivacyMonitor } from './monitor.js';
import { createBrowserPrivacyPort } from './tcc.js';

function localStorageStore(key: string): StorePort | undefined {
  if (typeof globalThis.localStorage === 'undefined') return undefined;
  return {
    load: () => {
      try {
        return globalThis.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    save: (text) => {
      try {
        globalThis.localStorage.setItem(key, text);
      } catch {
        // Ignore quota / privacy mode errors.
      }
    },
  };
}

export interface BrowserPrivacyStack {
  readonly privacy: PrivacyPort;
  readonly mediaPrivacy: MediaPrivacyPort;
  readonly audioFx: AudioFxPort;
  readonly cameraFx: CameraFxPort;
  readonly dispose: () => void;
}

/**
 * Creates the complete dual-mode Browser Testbench privacy & media-effects stack
 * (`PrivacyPort`, `MediaPrivacyPort`, `AudioFxPort`, `CameraFxPort`) with TCC revocation
 * linked directly to immediate WebRTC / simulated stream teardown.
 */
export function createBrowserPrivacyStack(
  options: {
    readonly onOpenCategoryInSettings?: (category: PrivacyCategoryId, client?: string) => void;
    readonly persist?: boolean;
  } = {},
): BrowserPrivacyStack {
  const persist = options.persist ?? true;
  let revokeRef: ((service: TccService, client: string) => void) | null = null;
  let audioAttachRef: ((client: string, stream: MediaStream | null) => void) | null = null;

  const privacy = createBrowserPrivacyPort({
    store: persist ? localStorageStore('yuzu.tcc.v1') : undefined,
    onRevoke: (service, client) => revokeRef?.(service, client),
    onOpenCategoryInSettings: options.onOpenCategoryInSettings,
  });

  const monitor = createBrowserMediaPrivacyMonitor({
    privacy,
    onStreamChange: (kind, client, stream) => {
      if (kind === 'microphone') audioAttachRef?.(client, stream);
    },
  });
  revokeRef = monitor.revokeClientService;

  const audioFx = createBrowserAudioFxPort({
    store: persist ? localStorageStore('yuzu.audiofx.v1') : undefined,
    mediaPrivacy: monitor.port,
    getMediaStream: (client) => monitor.getMediaStream('microphone', client),
  });
  audioAttachRef = audioFx.attachStream;

  const cameraFx = createBrowserCameraFxPort({
    store: persist ? localStorageStore('yuzu.camfx.v1') : undefined,
    mediaPrivacy: monitor.port,
    getCameraStream: (client) => monitor.getMediaStream('camera', client),
    getScreenStream: () => monitor.getMediaStream('screen'),
  });

  return {
    privacy,
    mediaPrivacy: monitor.port,
    audioFx: audioFx.port,
    cameraFx: cameraFx.port,
    dispose: () => {
      cameraFx.dispose();
      audioFx.dispose();
      monitor.dispose();
    },
  };
}
