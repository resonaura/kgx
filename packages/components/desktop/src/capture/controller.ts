/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../core/ports.js';
import type { ShortcutManager } from '../shortcuts/manager.js';
import { createBrowserCaptureBackend } from './browser-backend.js';
import {
  finalizeCaptureItem,
  initialCaptureState,
  loadCapturePersistence,
  saveCapturePersistence,
  wireCaptureShortcuts,
} from './persistence.js';
import {
  isRecordingMode,
  type CaptureArtifact,
  type CaptureBackend,
  type CaptureMode,
  type CaptureOptions,
  type CaptureRect,
  type CaptureSessionHandle,
  type CaptureState,
  type FloatingThumbnailItem,
} from './types.js';

const THUMBNAIL_TIMEOUT_MS = 5000;
const CLICK_RING_LIFETIME_MS = 550;

export interface CaptureControllerOptions {
  readonly backend?: CaptureBackend;
  readonly store?: StorePort;
  readonly onNotify?: (message: {
    readonly title: string;
    readonly body: string;
    readonly savedPath?: string;
  }) => void;
}

/** Stateful macOS-style Screenshot & Screen Recording controller. */
export class CaptureController {
  private backend: CaptureBackend;
  private readonly store?: StorePort;
  private readonly onNotify?: CaptureControllerOptions['onNotify'];
  private readonly listeners = new Set<() => void>();
  private readonly thumbTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private activeSession: CaptureSessionHandle | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | undefined;
  private recordingTick: ReturnType<typeof setInterval> | undefined;
  private clickRingSeq = 1;
  private current: CaptureState;

  constructor(options: CaptureControllerOptions = {}) {
    this.backend = options.backend ?? createBrowserCaptureBackend();
    this.store = options.store;
    this.onNotify = options.onNotify;
    const loaded = loadCapturePersistence(this.store);
    this.current = initialCaptureState(loaded.options, loaded.lastSelection);
  }

  readonly state = (): CaptureState => this.current;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  setBackend(backend: CaptureBackend): void {
    this.backend = backend;
  }
  setMode(mode: CaptureMode): void {
    this.set({ mode, lastError: null });
  }
  setHoveredWindow(windowId: number | null): void {
    if (this.current.hoveredWindowId !== windowId) this.set({ hoveredWindowId: windowId });
  }

  bindShortcuts(shortcuts: ShortcutManager): () => void {
    return wireCaptureShortcuts(shortcuts, {
      captureEntireScreen: (clip) => this.captureEntireScreen(clip),
      startSelection: (clip) => this.startSelection(clip),
      openHud: () => this.openHud(),
      stopRecording: () =>
        this.current.phase === 'recording' ? this.stopRecording() : Promise.resolve(null),
      toggleWindowFromChord: () => {
        if (this.current.phase === 'crosshair') this.set({ phase: 'window-pick' });
        else if (this.current.phase === 'window-pick') this.set({ phase: 'crosshair' });
        else this.set({ phase: 'window-pick', mode: 'capture-window', clipboardOnly: false });
      },
    });
  }

  async refreshAudioDevices(): Promise<void> {
    try {
      this.set({ audioDevices: await this.backend.enumerateAudioInputs() });
    } catch {
      this.set({ audioDevices: [] });
    }
  }

  setOptions(patch: Partial<CaptureOptions>): void {
    this.set({ options: { ...this.current.options, ...patch } });
    saveCapturePersistence(this.store, this.current.options, this.current.selectionRect);
  }

  setSelectionRect(rect: CaptureRect | null): void {
    this.set({ selectionRect: rect });
    if (rect && this.current.options.rememberLastSelection) {
      saveCapturePersistence(this.store, this.current.options, rect);
    }
  }

  async pickOtherFolder(): Promise<void> {
    const chosen = await this.backend.pickOtherLocation?.();
    if (chosen) this.setOptions({ saveTo: 'other', customFolder: chosen });
  }

  async captureEntireScreen(clipboardOnly = false): Promise<CaptureArtifact | null> {
    this.clearCountdown();
    if (this.current.phase !== 'recording') this.set({ phase: 'idle', hoveredWindowId: null });
    return this.performImageCapture({ mode: 'screen' }, clipboardOnly);
  }

  startSelection(clipboardOnly = false): void {
    if (this.current.phase === 'recording') return;
    this.clearCountdown();
    const fresh = { hoveredWindowId: null, lastError: null };
    this.set({ ...fresh, phase: 'crosshair', mode: 'capture-portion', clipboardOnly });
  }

  toggleWindowPickMode(): void {
    if (this.current.phase === 'crosshair') {
      this.set({ phase: 'window-pick', mode: 'capture-window' });
    } else if (this.current.phase === 'window-pick') {
      this.set({ phase: 'crosshair', mode: 'capture-portion' });
    }
  }

  openHud(mode?: CaptureMode): void {
    if (this.current.phase === 'recording') return;
    this.clearCountdown();
    this.set({
      phase: 'hud',
      ...(mode ? { mode } : {}),
      clipboardOnly: false,
      lastError: null,
    });
    void this.refreshAudioDevices();
  }

  async completeRegionCapture(rect: CaptureRect): Promise<CaptureArtifact | null> {
    if (rect.width < 4 || rect.height < 4) {
      this.cancel();
      return null;
    }
    const clipboardOnly = this.current.clipboardOnly;
    if (this.current.options.rememberLastSelection) {
      this.set({ selectionRect: rect });
      saveCapturePersistence(this.store, this.current.options, rect);
    }
    this.set({ phase: 'idle', hoveredWindowId: null });
    return this.performImageCapture({ mode: 'portion', rect }, clipboardOnly, true);
  }

  async selectWindow(
    windowId: number,
    rect: CaptureRect,
    omitShadow = false,
  ): Promise<CaptureArtifact | null> {
    const clipboardOnly = this.current.clipboardOnly;
    const recording = this.current.phase === 'hud' && this.current.mode === 'record-window';
    this.set({ phase: 'idle', hoveredWindowId: null });
    if (recording) {
      await this.runWithTimer(() => this.startRecordingNow('window', rect, windowId));
      return null;
    }
    return this.performImageCapture(
      { mode: 'window', rect, windowId, omitShadow },
      clipboardOnly,
      true,
    );
  }

  async executeHud(
    defaultRect?: CaptureRect,
    selectedWindow?: { readonly id: number; readonly rect: CaptureRect },
  ): Promise<void> {
    const { mode, options, selectionRect } = this.current;
    const rect = selectionRect ?? defaultRect;
    await this.runWithTimer(async () => {
      if (isRecordingMode(mode)) {
        const kind =
          mode === 'record-window' ? 'window' : mode === 'record-portion' ? 'portion' : 'screen';
        await this.startRecordingNow(
          kind,
          kind === 'window' ? selectedWindow?.rect : kind === 'portion' ? rect : undefined,
          kind === 'window' ? selectedWindow?.id : undefined,
        );
      } else {
        const kind =
          mode === 'capture-window' ? 'window' : mode === 'capture-portion' ? 'portion' : 'screen';
        this.set({ phase: 'idle', hoveredWindowId: null });
        await this.performImageCapture(
          {
            mode: kind,
            ...(kind === 'window' && selectedWindow
              ? { windowId: selectedWindow.id, rect: selectedWindow.rect }
              : kind === 'portion' && rect
                ? { rect }
                : {}),
          },
          options.saveTo === 'clipboard',
        );
      }
    });
  }

  async stopRecording(): Promise<CaptureArtifact | null> {
    const session = this.activeSession;
    this.activeSession = null;
    this.clearRecordingTick();
    if (!session) {
      this.set({ phase: 'idle', recordingStartedAt: null, recordingElapsedMs: 0, clickRings: [] });
      return null;
    }
    try {
      const artifact = await session.stop();
      this.set({
        phase: 'idle',
        recordingStartedAt: null,
        recordingElapsedMs: 0,
        clickRings: [],
        recentActivity: { kind: 'recording', label: 'Screen Recording recently', at: Date.now() },
      });
      if (artifact) await this.presentArtifact(artifact, false);
      return artifact;
    } catch (error) {
      this.set({
        phase: 'idle',
        recordingStartedAt: null,
        recordingElapsedMs: 0,
        lastError: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  cancel(): void {
    this.clearCountdown();
    if (this.current.phase === 'recording') {
      this.activeSession?.cancel();
      this.activeSession = null;
      this.clearRecordingTick();
    }
    this.set({
      phase: 'idle',
      hoveredWindowId: null,
      countdownRemaining: 0,
      recordingStartedAt: null,
      recordingElapsedMs: 0,
      clickRings: [],
      lastError: null,
    });
  }

  recordMouseClick(x: number, y: number): void {
    if (this.current.phase !== 'recording' || !this.current.options.showMouseClicks) return;
    const now = Date.now();
    const id = this.clickRingSeq++;
    const live = this.current.clickRings.filter((r) => now - r.at < CLICK_RING_LIFETIME_MS);
    this.set({ clickRings: [...live, { id, x, y, at: now }] });
    setTimeout(() => {
      const pruned = this.current.clickRings.filter((r) => r.id !== id);
      if (pruned.length !== this.current.clickRings.length) this.set({ clickRings: pruned });
    }, CLICK_RING_LIFETIME_MS);
  }

  hoverThumbnail(id: string, hovered: boolean): void {
    this.set({
      thumbnails: this.current.thumbnails.map((t) =>
        t.artifact.id === id ? { ...t, hovered } : t,
      ),
    });
    if (hovered) {
      clearTimeout(this.thumbTimers.get(id));
      this.thumbTimers.delete(id);
    } else if (this.current.previewId !== id) {
      this.scheduleThumbnailDismiss(id);
    }
  }

  async commitAndDismissThumbnail(id: string): Promise<void> {
    clearTimeout(this.thumbTimers.get(id));
    this.thumbTimers.delete(id);
    const item = this.current.thumbnails.find((t) => t.artifact.id === id);
    this.set({
      thumbnails: this.current.thumbnails.filter((t) => t.artifact.id !== id),
      ...(this.current.previewId === id ? { previewId: null } : {}),
    });
    if (item) await this.finalizeArtifact(item);
  }

  async copyArtifact(id: string): Promise<boolean> {
    const item = this.current.thumbnails.find((t) => t.artifact.id === id);
    if (!item) return false;
    const ok = await this.backend.copyArtifact(item.artifact);
    if (ok) this.updateArtifact(id, { ...item.artifact, copiedToClipboard: true });
    return ok;
  }

  async saveArtifactToDesktop(id: string): Promise<string | undefined> {
    const item = this.current.thumbnails.find((t) => t.artifact.id === id);
    if (!item) return undefined;
    const savedPath = await this.backend.saveArtifact(item.artifact, 'desktop');
    if (savedPath) this.updateArtifact(id, { ...item.artifact, savedPath });
    return savedPath;
  }

  revealInFiles(id: string): void {
    const item = this.current.thumbnails.find((t) => t.artifact.id === id);
    if (!item) return;
    if (item.artifact.savedPath) {
      this.backend.revealInFiles?.(item.artifact.savedPath);
      return;
    }
    void this.saveArtifactToDesktop(id).then((savedPath) => {
      if (savedPath) this.backend.revealInFiles?.(savedPath);
    });
  }

  async deleteThumbnail(id: string): Promise<void> {
    clearTimeout(this.thumbTimers.get(id));
    this.thumbTimers.delete(id);
    const item = this.current.thumbnails.find((t) => t.artifact.id === id);
    this.set({
      thumbnails: this.current.thumbnails.filter((t) => t.artifact.id !== id),
      ...(this.current.previewId === id ? { previewId: null } : {}),
    });
    if (item?.artifact.savedPath) await this.backend.deleteArtifact?.(item.artifact.savedPath);
  }

  openPreview(id: string): void {
    clearTimeout(this.thumbTimers.get(id));
    this.thumbTimers.delete(id);
    this.set({ previewId: id });
  }

  closePreview(commit = true): void {
    const id = this.current.previewId;
    this.set({ previewId: null });
    if (id && commit) void this.commitAndDismissThumbnail(id);
  }

  updateArtifact(id: string, artifact: CaptureArtifact): void {
    this.set({
      thumbnails: this.current.thumbnails.map((item) =>
        item.artifact.id === id ? { ...item, artifact } : item,
      ),
    });
  }

  dispose(): void {
    this.cancel();
    for (const timer of this.thumbTimers.values()) clearTimeout(timer);
    this.thumbTimers.clear();
    this.listeners.clear();
  }

  private async runWithTimer(action: () => Promise<void>): Promise<void> {
    const seconds = this.current.options.timerSeconds;
    if (seconds <= 0) {
      await action();
      return;
    }
    this.clearCountdown();
    this.set({ phase: 'countdown', countdownRemaining: seconds });
    this.countdownTimer = setInterval(() => {
      const next = this.current.countdownRemaining - 1;
      if (next <= 0) {
        this.clearCountdown();
        void action();
      } else {
        this.set({ countdownRemaining: next });
      }
    }, 1000);
  }

  private async startRecordingNow(
    kind: 'screen' | 'window' | 'portion',
    rect?: CaptureRect,
    windowId?: number,
  ): Promise<void> {
    this.clearCountdown();
    this.set({ phase: 'idle', hoveredWindowId: null });
    try {
      const { options } = this.current;
      this.activeSession = await this.backend.startRecording({
        mode: kind,
        ...(rect ? { rect } : {}),
        ...(windowId !== undefined ? { windowId } : {}),
        microphoneId: options.microphoneId,
        captureSystemAudio: options.captureSystemAudio,
        showMouseClicks: options.showMouseClicks,
      });
      const startedAt = Date.now();
      this.set({
        phase: 'recording',
        recordingStartedAt: startedAt,
        recordingElapsedMs: 0,
        lastError: null,
        recentActivity: { kind: 'recording', label: 'Screen Recording active', at: startedAt },
      });
      this.clearRecordingTick();
      this.recordingTick = setInterval(() => {
        if (this.current.phase !== 'recording' || this.current.recordingStartedAt === null) return;
        this.set({ recordingElapsedMs: Date.now() - this.current.recordingStartedAt });
      }, 250);
    } catch (error) {
      this.set({
        phase: 'idle',
        lastError: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async performImageCapture(
    request: {
      readonly mode: 'screen' | 'window' | 'portion';
      readonly rect?: CaptureRect;
      readonly windowId?: number;
      readonly omitShadow?: boolean;
    },
    clipboardOnly: boolean,
    /** What was chosen by hand is wanted somewhere at once: it goes to the clipboard as well. */
    chosen = false,
  ): Promise<CaptureArtifact | null> {
    try {
      const taken = await this.backend.captureImage({
        ...request,
        showPointer: this.current.options.showMousePointer,
      });
      this.set({
        recentActivity: { kind: 'screenshot', label: 'Screenshot recently', at: Date.now() },
        lastError: null,
      });
      const copied = (chosen || clipboardOnly) && (await this.backend.copyArtifact(taken));
      const artifact = copied ? { ...taken, copiedToClipboard: true } : taken;
      await this.presentArtifact(artifact, clipboardOnly);
      return artifact;
    } catch (error) {
      this.set({ lastError: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }

  private async presentArtifact(artifact: CaptureArtifact, clipboardOnly: boolean): Promise<void> {
    const { options } = this.current;
    const item: FloatingThumbnailItem = {
      artifact,
      destination: clipboardOnly ? 'clipboard' : options.saveTo,
      ...(options.customFolder ? { customFolder: options.customFolder } : {}),
      clipboardOnly,
      hovered: false,
      createdAt: Date.now(),
    };
    if (options.showFloatingThumbnail) {
      this.set({ thumbnails: [...this.current.thumbnails, item] });
      this.scheduleThumbnailDismiss(artifact.id);
    } else {
      await this.finalizeArtifact(item);
    }
  }

  private async finalizeArtifact(item: FloatingThumbnailItem): Promise<void> {
    await finalizeCaptureItem(this.backend, item, this.onNotify);
  }

  private scheduleThumbnailDismiss(id: string): void {
    clearTimeout(this.thumbTimers.get(id));
    const timer = setTimeout(() => {
      this.thumbTimers.delete(id);
      const item = this.current.thumbnails.find((t) => t.artifact.id === id);
      if (!item || item.hovered || this.current.previewId === id) return;
      void this.commitAndDismissThumbnail(id);
    }, THUMBNAIL_TIMEOUT_MS);
    this.thumbTimers.set(id, timer);
  }

  private clearCountdown(): void {
    clearInterval(this.countdownTimer);
    this.countdownTimer = undefined;
  }
  private clearRecordingTick(): void {
    clearInterval(this.recordingTick);
    this.recordingTick = undefined;
  }
  private set(patch: Partial<CaptureState>): void {
    this.current = { ...this.current, ...patch };
    for (const listener of this.listeners) listener();
  }
}
