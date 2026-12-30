/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../core/ports.js';
import type { ShortcutManager } from '../shortcuts/manager.js';
import {
  DEFAULT_CAPTURE_OPTIONS,
  type CaptureBackend,
  type CaptureOptions,
  type CaptureRect,
  type FloatingThumbnailItem,
} from './types.js';

export function loadCapturePersistence(store?: StorePort): {
  readonly options: CaptureOptions;
  readonly lastSelection: CaptureRect | null;
} {
  if (!store) return { options: DEFAULT_CAPTURE_OPTIONS, lastSelection: null };
  try {
    const raw = store.load();
    if (!raw) return { options: DEFAULT_CAPTURE_OPTIONS, lastSelection: null };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const opts = (parsed.options ?? {}) as Record<string, unknown>;
    const timer = opts.timerSeconds === 5 || opts.timerSeconds === 10 ? opts.timerSeconds : 0;
    const saveTo =
      opts.saveTo === 'desktop' ||
      opts.saveTo === 'documents' ||
      opts.saveTo === 'clipboard' ||
      opts.saveTo === 'other'
        ? opts.saveTo
        : 'desktop';
    const options: CaptureOptions = {
      saveTo,
      ...(typeof opts.customFolder === 'string' ? { customFolder: opts.customFolder } : {}),
      timerSeconds: timer,
      microphoneId: typeof opts.microphoneId === 'string' ? opts.microphoneId : null,
      captureSystemAudio: opts.captureSystemAudio === true,
      showFloatingThumbnail: opts.showFloatingThumbnail !== false,
      rememberLastSelection: opts.rememberLastSelection !== false,
      showMousePointer: opts.showMousePointer === true,
      showMouseClicks: opts.showMouseClicks !== false,
    };
    const sel = parsed.lastSelection as Record<string, unknown> | undefined;
    const lastSelection =
      options.rememberLastSelection &&
      sel &&
      typeof sel.x === 'number' &&
      typeof sel.y === 'number' &&
      typeof sel.width === 'number' &&
      typeof sel.height === 'number' &&
      sel.width >= 12 &&
      sel.height >= 12
        ? { x: sel.x, y: sel.y, width: sel.width, height: sel.height }
        : null;
    return { options, lastSelection };
  } catch {
    return { options: DEFAULT_CAPTURE_OPTIONS, lastSelection: null };
  }
}

export function saveCapturePersistence(
  store: StorePort | undefined,
  options: CaptureOptions,
  selectionRect: CaptureRect | null,
): void {
  if (!store) return;
  try {
    store.save(
      JSON.stringify(
        {
          options,
          lastSelection: options.rememberLastSelection ? selectionRect : null,
        },
        null,
        2,
      ),
    );
  } catch {
    // Ignore storage write failure.
  }
}

export function initialCaptureState(
  options: CaptureOptions,
  lastSelection: CaptureRect | null,
): import('./types.js').CaptureState {
  return {
    phase: 'idle',
    mode: 'capture-portion',
    clipboardOnly: false,
    options,
    selectionRect: lastSelection,
    hoveredWindowId: null,
    audioDevices: [],
    countdownRemaining: 0,
    recordingStartedAt: null,
    recordingElapsedMs: 0,
    thumbnails: [],
    previewId: null,
    clickRings: [],
    recentActivity: null,
    lastError: null,
  };
}

export interface CaptureShortcutTarget {
  captureEntireScreen(clipboardOnly?: boolean): Promise<unknown>;
  startSelection(clipboardOnly?: boolean): void;
  openHud(): void;
  stopRecording(): Promise<unknown>;
  toggleWindowFromChord(): void;
}

export function wireCaptureShortcuts(
  shortcuts: ShortcutManager,
  target: CaptureShortcutTarget,
): () => void {
  const unsubs = [
    shortcuts.bindHandler('capture-screen', () => void target.captureEntireScreen(false)),
    shortcuts.bindHandler('capture-screen-clipboard', () => void target.captureEntireScreen(true)),
    shortcuts.bindHandler('capture-selection', () => target.startSelection(false)),
    shortcuts.bindHandler('capture-selection-clipboard', () => target.startSelection(true)),
    shortcuts.bindHandler('capture-window-chord', () => target.toggleWindowFromChord()),
    shortcuts.bindHandler('capture-hud', () => target.openHud()),
    shortcuts.bindHandler('capture-stop-recording', () => void target.stopRecording()),
  ];
  return () => unsubs.forEach((fn) => fn());
}

export async function finalizeCaptureItem(
  backend: CaptureBackend,
  item: FloatingThumbnailItem,
  onNotify?: (message: {
    readonly title: string;
    readonly body: string;
    readonly savedPath?: string;
  }) => void,
): Promise<void> {
  if (item.clipboardOnly || item.destination === 'clipboard') {
    if (!item.artifact.copiedToClipboard) await backend.copyArtifact(item.artifact);
    onNotify?.({
      title: item.artifact.kind === 'image' ? 'Screenshot Copied' : 'Recording Ready',
      body: 'Copied to Clipboard',
    });
    return;
  }
  if (item.artifact.savedPath) return;
  const savedPath = await backend.saveArtifact(item.artifact, item.destination, item.customFolder);
  onNotify?.({
    title: item.artifact.kind === 'image' ? 'Screenshot Saved' : 'Screen Recording Saved',
    body: item.artifact.filename,
    ...(savedPath ? { savedPath } : {}),
  });
}
