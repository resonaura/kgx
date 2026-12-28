/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type CaptureMode =
  | 'capture-screen'
  | 'capture-window'
  | 'capture-portion'
  | 'record-screen'
  | 'record-window'
  | 'record-portion';

export type SaveDestination = 'desktop' | 'documents' | 'clipboard' | 'other';

export type CapturePhase = 'idle' | 'crosshair' | 'window-pick' | 'hud' | 'countdown' | 'recording';

export interface CaptureRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface CaptureAudioDevice {
  readonly id: string;
  readonly label: string;
  readonly kind: 'mic' | 'system';
}

export interface CaptureOptions {
  readonly saveTo: SaveDestination;
  readonly customFolder?: string;
  readonly timerSeconds: 0 | 5 | 10;
  readonly microphoneId: string | null;
  readonly captureSystemAudio: boolean;
  readonly showFloatingThumbnail: boolean;
  readonly rememberLastSelection: boolean;
  readonly showMousePointer: boolean;
  readonly showMouseClicks: boolean;
}

export const DEFAULT_CAPTURE_OPTIONS: CaptureOptions = {
  saveTo: 'desktop',
  timerSeconds: 0,
  microphoneId: null,
  captureSystemAudio: false,
  showFloatingThumbnail: true,
  rememberLastSelection: true,
  showMousePointer: false,
  showMouseClicks: true,
};

export interface CaptureArtifact {
  readonly id: string;
  readonly kind: 'image' | 'video';
  readonly filename: string;
  readonly mimeType: string;
  readonly dataUrl: string;
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly durationMs?: number;
  readonly createdAt: number;
  readonly savedPath?: string;
  readonly copiedToClipboard?: boolean;
  readonly trimStartSec?: number;
  readonly trimEndSec?: number;
}

export interface CaptureImageRequest {
  readonly mode: 'screen' | 'window' | 'portion';
  readonly rect?: CaptureRect;
  readonly windowId?: number;
  readonly omitShadow?: boolean;
  readonly showPointer?: boolean;
}

export interface CaptureRecordingRequest {
  readonly mode: 'screen' | 'window' | 'portion';
  readonly rect?: CaptureRect;
  readonly windowId?: number;
  readonly microphoneId: string | null;
  readonly captureSystemAudio: boolean;
  readonly showMouseClicks: boolean;
}

export interface CaptureSessionHandle {
  stop(): Promise<CaptureArtifact | null>;
  cancel(): void;
}

/**
 * Dual-platform capture abstraction implemented by:
 * 1. Linux / Wayland Native Backend (`apps/yuzuos/src/services/capture.ts`: PipeWire, grim,
 *    wf-recorder / ffmpeg, xdg-desktop-portal, wl-copy).
 * 2. Browser Testbench Backend (`browser-backend.ts`: WASM canvas / `getDisplayMedia` +
 *    `MediaRecorder` + VFS save & Clipboard).
 */
export interface CaptureBackend {
  readonly name: 'linux-wayland' | 'browser';
  enumerateAudioInputs(): Promise<readonly CaptureAudioDevice[]>;
  captureImage(request: CaptureImageRequest): Promise<CaptureArtifact>;
  startRecording(request: CaptureRecordingRequest): Promise<CaptureSessionHandle>;
  saveArtifact(
    artifact: CaptureArtifact,
    destination: SaveDestination,
    customFolder?: string,
  ): Promise<string | undefined>;
  copyArtifact(artifact: CaptureArtifact): Promise<boolean>;
  deleteArtifact?(savedPath: string): Promise<void>;
  revealInFiles?(savedPath: string): void;
  pickOtherLocation?(): Promise<string | null>;
}

export interface FloatingThumbnailItem {
  readonly artifact: CaptureArtifact;
  readonly destination: SaveDestination;
  readonly customFolder?: string;
  readonly clipboardOnly: boolean;
  readonly hovered: boolean;
  readonly createdAt: number;
}

export interface CaptureClickRing {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly at: number;
}

export interface CaptureRecentActivity {
  readonly kind: 'screenshot' | 'recording';
  readonly label: string;
  readonly at: number;
}

export interface CaptureState {
  readonly phase: CapturePhase;
  readonly mode: CaptureMode;
  readonly clipboardOnly: boolean;
  readonly options: CaptureOptions;
  readonly selectionRect: CaptureRect | null;
  readonly hoveredWindowId: number | null;
  readonly audioDevices: readonly CaptureAudioDevice[];
  readonly countdownRemaining: number;
  readonly recordingStartedAt: number | null;
  readonly recordingElapsedMs: number;
  readonly thumbnails: readonly FloatingThumbnailItem[];
  readonly previewId: string | null;
  readonly clickRings: readonly CaptureClickRing[];
  readonly recentActivity: CaptureRecentActivity | null;
  readonly lastError: string | null;
}

export const isRecordingMode = (mode: CaptureMode): boolean => mode.startsWith('record-');

export function captureFilename(kind: 'image' | 'video', ext: string, at = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  const time = `${pad(at.getHours())}.${pad(at.getMinutes())}.${pad(at.getSeconds())}`;
  const prefix = kind === 'image' ? 'Screenshot' : 'Screen Recording';
  return `${prefix} ${date} at ${time}.${ext}`;
}
