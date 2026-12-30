/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { CaptureController } from '../../src/capture/controller.js';
import type { CaptureArtifact, CaptureBackend } from '../../src/capture/types.js';
import { ShortcutManager } from '../../src/shortcuts/manager.js';
import { createMemoryStore } from '../../src/mocks/system.js';

function fakeArtifact(kind: 'image' | 'video', id: string): CaptureArtifact {
  return {
    id,
    kind,
    filename: kind === 'image' ? 'Screenshot.png' : 'Screen Recording.webm',
    mimeType: kind === 'image' ? 'image/png' : 'video/webm',
    dataUrl: 'data:image/png;base64,AAAA',
    bytes: new Uint8Array([1, 2, 3, 4]),
    width: 640,
    height: 400,
    ...(kind === 'video' ? { durationMs: 3200 } : {}),
    createdAt: Date.now(),
  };
}

function createFakeBackend() {
  const saved: { artifact: CaptureArtifact; destination: string; folder?: string }[] = [];
  const copied: CaptureArtifact[] = [];
  const deleted: string[] = [];
  let seq = 1;
  const backend: CaptureBackend = {
    name: 'browser',
    enumerateAudioInputs: vi.fn(async () => [
      { id: 'mic-1', label: 'Built-in Microphone', kind: 'mic' as const },
    ]),
    captureImage: vi.fn(async () => fakeArtifact('image', `img-${seq++}`)),
    startRecording: vi.fn(async () => ({
      stop: async () => fakeArtifact('video', `vid-${seq++}`),
      cancel: () => undefined,
    })),
    saveArtifact: vi.fn(async (artifact, destination, folder) => {
      saved.push({ artifact, destination, ...(folder ? { folder } : {}) });
      return `/home/yuzu/${destination === 'documents' ? 'Documents' : 'Desktop'}/${artifact.filename}`;
    }),
    copyArtifact: vi.fn(async (artifact) => {
      copied.push(artifact);
      return true;
    }),
    deleteArtifact: vi.fn(async (savedPath) => {
      deleted.push(savedPath);
    }),
  };
  return { backend, saved, copied, deleted };
}

describe('CaptureController & ShortcutManager integration', () => {
  it('triggers Shift+Cmd+3 full capture, Shift+Cmd+4 crosshair + Space window chord, and Shift+Cmd+5 HUD', async () => {
    const { backend, saved, copied } = createFakeBackend();
    const shortcuts = new ShortcutManager();
    const capture = new CaptureController({ backend });
    capture.setOptions({ showFloatingThumbnail: false });
    capture.bindShortcuts(shortcuts);

    // Shift+Cmd+3 -> saves directly when floating thumbnail is off
    expect(shortcuts.dispatch('shift-super-3')).toBe(true);
    await new Promise((r) => setTimeout(r, 10));
    expect(saved).toHaveLength(1);
    expect(capture.state().recentActivity?.label).toBe('Screenshot recently');

    // Ctrl+Shift+Cmd+3 -> copies directly to clipboard
    expect(shortcuts.dispatch('ctrl-shift-super-3')).toBe(true);
    await new Promise((r) => setTimeout(r, 10));
    expect(copied).toHaveLength(1);

    // Shift+Cmd+4 enters crosshair, followed by Space toggles Window Capture Mode
    expect(shortcuts.dispatch('shift-super-4', { nowMs: 1000 })).toBe(true);
    expect(capture.state().phase).toBe('crosshair');
    expect(shortcuts.dispatch('space', { nowMs: 1200 })).toBe(true);
    expect(capture.state().phase).toBe('window-pick');

    // Shift+Cmd+5 opens HUD toolbar
    expect(shortcuts.dispatch('shift-super-5')).toBe(true);
    expect(capture.state().phase).toBe('hud');
    capture.dispose();
  });

  it('starts screen recording, hides HUD, stops via Cmd+Ctrl+Esc, and queues Floating Thumbnail', async () => {
    const { backend, saved } = createFakeBackend();
    const shortcuts = new ShortcutManager();
    const store = createMemoryStore();
    const capture = new CaptureController({ backend, store });
    capture.bindShortcuts(shortcuts);

    capture.openHud('record-portion');
    capture.setSelectionRect({ x: 100, y: 100, width: 400, height: 300 });
    await capture.executeHud();
    expect(capture.state().phase).toBe('recording');
    expect(capture.state().recordingStartedAt).not.toBeNull();

    // Stop via global emergency shortcut Cmd+Ctrl+Esc
    expect(shortcuts.dispatch('ctrl-super-escape')).toBe(true);
    await new Promise((r) => setTimeout(r, 10));
    expect(capture.state().phase).toBe('idle');
    expect(capture.state().thumbnails).toHaveLength(1);
    const thumbId = capture.state().thumbnails[0]!.artifact.id;

    // Hover pauses dismiss; commit & dismiss saves artifact to disk
    capture.hoverThumbnail(thumbId, true);
    expect(capture.state().thumbnails[0]?.hovered).toBe(true);
    await capture.commitAndDismissThumbnail(thumbId);
    expect(capture.state().thumbnails).toHaveLength(0);
    expect(saved).toHaveLength(1);

    // Remembered selection persists in store
    const reloaded = new CaptureController({ backend, store });
    expect(reloaded.state().selectionRect).toEqual({ x: 100, y: 100, width: 400, height: 300 });
    capture.dispose();
    reloaded.dispose();
  });

  it('runs a visual countdown when Timer is set before executing capture', async () => {
    vi.useFakeTimers();
    try {
      const { backend } = createFakeBackend();
      const capture = new CaptureController({ backend });
      capture.openHud('capture-screen');
      capture.setOptions({ timerSeconds: 5 });
      void capture.executeHud();
      expect(capture.state().phase).toBe('countdown');
      expect(capture.state().countdownRemaining).toBe(5);
      await vi.advanceTimersByTimeAsync(2000);
      expect(capture.state().countdownRemaining).toBe(3);
      await vi.advanceTimersByTimeAsync(3100);
      expect(backend.captureImage).toHaveBeenCalledTimes(1);
      capture.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('puts a chosen area into the clipboard at once and still saves it, a whole screen not', async () => {
    const { backend, saved } = createFakeBackend();
    const capture = new CaptureController({ backend });
    capture.startSelection();
    const area = { x: 10, y: 10, width: 200, height: 100 };
    expect((await capture.completeRegionCapture(area))?.copiedToClipboard).toBe(true);
    expect(backend.copyArtifact).toHaveBeenCalledTimes(1);
    const [thumbnail] = capture.state().thumbnails;
    await capture.commitAndDismissThumbnail(thumbnail?.artifact.id ?? '');
    expect(saved).toHaveLength(1);
    await capture.captureEntireScreen();
    expect(backend.copyArtifact).toHaveBeenCalledTimes(1);
    capture.dispose();
  });
});
