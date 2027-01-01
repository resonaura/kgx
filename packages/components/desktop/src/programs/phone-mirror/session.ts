/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostKeyEvent } from '@kgx/host';
import { createValue } from '../../core/value.js';
import type {
  MirrorHardwareButton,
  MirrorHost,
  MirrorOrientation,
  MirrorProvider,
  MirrorState,
  MirrorTransportMode,
} from './types.js';

/** Portrait window (iPhone 19.5:9 body 288×624 + 38px top reveal slot + 5px side/bottom sleeve). */
export const PORTRAIT_WINDOW = { width: 298, height: 667 } as const;
/** Landscape window (iPhone 19.5:9 body 624×288 + 38px top reveal slot + 5px side/bottom sleeve). */
export const LANDSCAPE_WINDOW = { width: 634, height: 331 } as const;

const HOVER_LEAVE_DELAY_MS = 420;

const unrefTimer = (timer: unknown): void => {
  if (typeof timer === 'object' && timer !== null && 'unref' in timer && typeof timer.unref === 'function') {
    timer.unref();
  }
};

/** Maps window-local pointer pixels inside the screen viewport into normalized `[0, 1]` device coords. */
export function mapViewportToDevice(
  localX: number,
  localY: number,
  viewportW: number,
  viewportH: number,
): { readonly x: number; readonly y: number } {
  const x = viewportW > 0 ? Math.min(1, Math.max(0, localX / viewportW)) : 0.5;
  const y = viewportH > 0 ? Math.min(1, Math.max(0, localY / viewportH)) : 0.5;
  return { x, y };
}

export interface MirrorUiState {
  readonly settingsOpen: boolean;
  readonly hoveredTop: boolean;
  readonly hoveredBottom: boolean;
  readonly lastShortcutNote: string;
}

/** Reactive session controller binding `MirrorProvider`, window orientation resize, input, and clipboard. */
export class PhoneMirrorSession {
  readonly ui = createValue<MirrorUiState>({
    settingsOpen: false,
    hoveredTop: false,
    hoveredBottom: false,
    lastShortcutNote: '',
  });

  private lastOrientation: MirrorOrientation = 'portrait';
  private hoverLeaveTimer: ReturnType<typeof setTimeout> | null = null;
  private noteTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly unsub: () => void;

  constructor(
    readonly provider: MirrorProvider,
    readonly host: MirrorHost = {},
  ) {
    this.lastOrientation = provider.state().orientation;
    this.unsub = provider.subscribe(() => {
      const next = provider.state().orientation;
      if (next !== this.lastOrientation) {
        this.lastOrientation = next;
        const dims = next === 'landscape' ? LANDSCAPE_WINDOW : PORTRAIT_WINDOW;
        this.host.onResizeWindow?.(dims.width, dims.height);
      }
    });
  }

  state(): MirrorState {
    return this.provider.state();
  }

  subscribe(listener: () => void): () => void {
    return this.provider.subscribe(listener);
  }

  setSettingsOpen(settingsOpen: boolean): void {
    if (settingsOpen && this.hoverLeaveTimer !== null) {
      clearTimeout(this.hoverLeaveTimer);
      this.hoverLeaveTimer = null;
    }
    this.ui.set((prev) => ({
      ...prev,
      settingsOpen,
      ...(settingsOpen ? { hoveredTop: true } : {}),
    }));
  }

  setHoveredTop(hoveredTop: boolean, immediate = false): void {
    if (hoveredTop) {
      if (this.hoverLeaveTimer !== null) {
        clearTimeout(this.hoverLeaveTimer);
        this.hoverLeaveTimer = null;
      }
      this.ui.set((prev) => (prev.hoveredTop ? prev : { ...prev, hoveredTop: true }));
      return;
    }
    if (immediate) {
      if (this.hoverLeaveTimer !== null) {
        clearTimeout(this.hoverLeaveTimer);
        this.hoverLeaveTimer = null;
      }
      this.ui.set((prev) => (!prev.hoveredTop ? prev : { ...prev, hoveredTop: false }));
      return;
    }
    if (this.hoverLeaveTimer !== null || !this.ui.state().hoveredTop) return;
    this.hoverLeaveTimer = setTimeout(() => {
      this.hoverLeaveTimer = null;
      this.ui.set((prev) => (prev.settingsOpen ? prev : { ...prev, hoveredTop: false }));
    }, HOVER_LEAVE_DELAY_MS);
    unrefTimer(this.hoverLeaveTimer);
  }

  setHoveredBottom(hoveredBottom: boolean): void {
    this.ui.set((prev) => (prev.hoveredBottom === hoveredBottom ? prev : { ...prev, hoveredBottom }));
  }

  private flashNote(note: string): void {
    if (this.noteTimer !== null) clearTimeout(this.noteTimer);
    this.ui.set((prev) => ({ ...prev, lastShortcutNote: note }));
    this.noteTimer = setTimeout(() => {
      this.noteTimer = null;
      this.ui.set((prev) =>
        prev.lastShortcutNote === note ? { ...prev, lastShortcutNote: '' } : prev,
      );
    }, 1800);
    unrefTimer(this.noteTimer);
  }

  async scan(): Promise<void> {
    await this.provider.scanDevices();
  }

  async connect(deviceId?: string, mode?: MirrorTransportMode): Promise<void> {
    await this.provider.connect(deviceId, mode);
  }

  async disconnect(): Promise<void> {
    await this.provider.disconnect();
  }

  async setTransport(mode: MirrorTransportMode): Promise<void> {
    await this.provider.setTransport(mode);
  }

  async toggleOrientation(): Promise<void> {
    const next: MirrorOrientation =
      this.provider.state().orientation === 'portrait' ? 'landscape' : 'portrait';
    await this.provider.setOrientation(next);
  }

  async toggleMute(): Promise<void> {
    const st = this.provider.state();
    await this.provider.setAudio(!st.audioMuted, st.audioVolume);
  }

  async setVolume(volume: number): Promise<void> {
    await this.provider.setAudio(volume <= 0.001, Math.min(1, Math.max(0, volume)));
  }

  async hardware(button: MirrorHardwareButton): Promise<void> {
    await this.provider.sendInput({ kind: 'hardware', button });
  }

  async pointerDown(x: number, y: number, pointerId = 1): Promise<void> {
    await this.provider.sendInput({ kind: 'pointer-down', x, y, pointerId });
  }

  async pointerMove(x: number, y: number, pointerId = 1): Promise<void> {
    await this.provider.sendInput({ kind: 'pointer-move', x, y, pointerId });
  }

  async pointerUp(x: number, y: number, pointerId = 1): Promise<void> {
    await this.provider.sendInput({ kind: 'pointer-up', x, y, pointerId });
  }

  async tap(x: number, y: number): Promise<void> {
    await this.provider.sendInput({ kind: 'tap', x, y });
  }

  async scroll(x: number, y: number, dx: number, dy: number, momentum = false): Promise<void> {
    await this.provider.sendInput({ kind: 'scroll', x, y, dx, dy, momentum });
  }

  async pinch(x: number, y: number, scale: number): Promise<void> {
    await this.provider.sendInput({ kind: 'pinch', x, y, scale });
  }

  async copyFromPhone(): Promise<void> {
    const text = await this.provider.bridgeClipboard('copy');
    if (text) {
      await this.host.writeClipboard?.(text);
      this.flashNote('mirrorCopied');
    }
  }

  async pasteToPhone(): Promise<void> {
    const text = await this.host.readClipboard?.();
    if (text) {
      await this.provider.bridgeClipboard('paste', text);
      this.flashNote('mirrorPasted');
    }
  }

  /**
   * Handles focused window keyboard shortcuts & typing:
   * - `Cmd+1` / `Super+1` → Home
   * - `Cmd+2` / `Super+2` → App Switcher
   * - `Cmd+3` / `Super+3` → Spotlight
   * - `Cmd+C` / `Cmd+V` → Shared Clipboard bridge
   * - `Cmd+L` → Lock/Wake, `Cmd+M` → Mute, `Cmd+Shift+R` → Rotate, `Cmd+,` → Settings
   */
  handleKeyDown(event: HostKeyEvent): boolean {
    const primary = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();

    if (event.key === 'Escape' && this.ui.state().settingsOpen) {
      this.setSettingsOpen(false);
      return true;
    }

    if (primary && !event.altKey) {
      if (key === '1') {
        void this.hardware('home');
        return true;
      }
      if (key === '2') {
        void this.hardware('app-switcher');
        return true;
      }
      if (key === '3') {
        void this.hardware('spotlight');
        return true;
      }
      if (key === 'c') {
        void this.copyFromPhone();
        return true;
      }
      if (key === 'v') {
        void this.pasteToPhone();
        return true;
      }
      if (key === 'l') {
        void this.hardware('lock');
        return true;
      }
      if (key === 'm') {
        void this.toggleMute();
        return true;
      }
      if (key === 'r' && event.shiftKey) {
        void this.toggleOrientation();
        return true;
      }
      if (key === ',') {
        this.setSettingsOpen(!this.ui.state().settingsOpen);
        return true;
      }
    }

    if (this.provider.state().phase !== 'streaming') return false;

    const printable = event.key.length === 1 && !event.metaKey && !event.ctrlKey;
    void this.provider.sendInput({
      kind: 'key',
      code: event.key,
      ...(printable ? { text: event.key } : {}),
      down: true,
      meta: Boolean(event.metaKey),
      ctrl: Boolean(event.ctrlKey),
      alt: Boolean(event.altKey),
      shift: Boolean(event.shiftKey),
    });
    return true;
  }

  dispose(): void {
    if (this.hoverLeaveTimer !== null) clearTimeout(this.hoverLeaveTimer);
    if (this.noteTimer !== null) clearTimeout(this.noteTimer);
    this.unsub();
    this.provider.dispose?.();
  }
}
