/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../core/ports.js';
import { AmbientSoundEngine, QuickVoiceMemoRecorder } from './ambient-audio.js';
import { CONTROL_BY_ID, DEFAULT_CONTROL_LAYOUT } from './catalog.js';
import type {
  AccessibilityControlsState,
  AirDropMode,
  BackgroundSoundKind,
  ControlCenterState,
  ControlSize,
  ControlSlotRect,
  DisplayEffectsState,
  PlacedControl,
} from './types.js';

export const CONTROL_GRID = {
  cols: 4,
  cell: 68,
  gap: 12,
  width: 4 * 68 + 3 * 12, // 308px
} as const;

const DEFAULT_DISPLAY: DisplayEffectsState = {
  nightShift: false,
  trueTone: true,
  screenMirroring: false,
  stageManager: false,
  airdrop: 'contacts',
  keyboardBrightness: 65,
  displaySleeping: false,
  screenSaverActive: false,
};

const DEFAULT_ACCESSIBILITY: AccessibilityControlsState = {
  reduceMotion: false,
  reduceTransparency: false,
  increaseContrast: false,
  invertColors: false,
  smartInvert: false,
  colorFilters: false,
  dimFlashingLights: false,
  showBorders: false,
  hoverText: false,
  hoverTyping: false,
  zoom: false,
  voiceOver: false,
  liveCaptions: false,
  hearing: false,
  backgroundSounds: false,
  backgroundSoundKind: 'rain',
  accessibilityKeyboard: false,
  alternatePointer: false,
  fullKeyboardAccess: false,
  headPointer: false,
  mouseKeys: false,
  slowKeys: false,
  stickyKeys: false,
  switchControl: false,
  voiceControl: false,
  vocalShortcuts: false,
  liveSpeech: false,
};

const DEMO_TRACKS = [
  { title: 'Not Playing', artist: '' },
  { title: 'Midnight Glass', artist: 'YuzuOS Ambient' },
  { title: 'Tahoe Drift', artist: 'Resonaura' },
  { title: 'Pacific Dusk', artist: 'KazumiGX Studio' },
] as const;

export function sizeSpans(size: ControlSize): { readonly cols: number; readonly rows: number } {
  switch (size) {
    case '1x1':
      return { cols: 1, rows: 1 };
    case '2x1':
      return { cols: 2, rows: 1 };
    case '2x2':
      return { cols: 2, rows: 2 };
    case '4x1':
      return { cols: 4, rows: 1 };
  }
}

/**
 * First-fit 4-column dense grid packer matching macOS Tahoe Control Center tile packing.
 * Places `Wi-Fi (2x1)` at (0,0), `Now Playing (2x2)` at (2,0), `Bluetooth (1x1)` at (0,1),
 * `AirDrop (1x1)` at (1,1), etc. with zero gaps or collisions.
 */
export function packControlGrid(items: readonly PlacedControl[]): {
  readonly slots: readonly ControlSlotRect[];
  readonly rows: number;
  readonly height: number;
} {
  const occupied = new Set<string>();
  const key = (c: number, r: number) => `${c},${r}`;
  const fits = (col: number, row: number, colSpan: number, rowSpan: number): boolean => {
    if (col + colSpan > CONTROL_GRID.cols) return false;
    for (let r = row; r < row + rowSpan; r += 1) {
      for (let c = col; c < col + colSpan; c += 1) {
        if (occupied.has(key(c, r))) return false;
      }
    }
    return true;
  };
  const mark = (col: number, row: number, colSpan: number, rowSpan: number): void => {
    for (let r = row; r < row + rowSpan; r += 1) {
      for (let c = col; c < col + colSpan; c += 1) {
        occupied.add(key(c, r));
      }
    }
  };

  const slots: ControlSlotRect[] = [];
  let maxRow = 0;

  for (const item of items) {
    const { cols: colSpan, rows: rowSpan } = sizeSpans(item.size);
    let placedCol = 0;
    let placedRow = 0;
    let found = false;
    for (let row = 0; !found && row < 64; row += 1) {
      for (let col = 0; col <= CONTROL_GRID.cols - colSpan; col += 1) {
        if (fits(col, row, colSpan, rowSpan)) {
          placedCol = col;
          placedRow = row;
          found = true;
          break;
        }
      }
    }
    mark(placedCol, placedRow, colSpan, rowSpan);
    maxRow = Math.max(maxRow, placedRow + rowSpan);
    const x = placedCol * (CONTROL_GRID.cell + CONTROL_GRID.gap);
    const y = placedRow * (CONTROL_GRID.cell + CONTROL_GRID.gap);
    const width = colSpan * CONTROL_GRID.cell + (colSpan - 1) * CONTROL_GRID.gap;
    const height = rowSpan * CONTROL_GRID.cell + (rowSpan - 1) * CONTROL_GRID.gap;
    slots.push({
      instanceId: item.instanceId,
      controlId: item.controlId,
      size: item.size,
      col: placedCol,
      row: placedRow,
      colSpan,
      rowSpan,
      x,
      y,
      width,
      height,
    });
  }

  const height =
    maxRow === 0 ? 0 : maxRow * CONTROL_GRID.cell + Math.max(0, maxRow - 1) * CONTROL_GRID.gap;
  return { slots, rows: maxRow, height };
}

function loadPersistedLayout(store?: StorePort): {
  readonly items: readonly PlacedControl[];
  readonly pinnedToMenuBar: readonly string[];
  readonly display: DisplayEffectsState;
} {
  if (!store) {
    return { items: DEFAULT_CONTROL_LAYOUT, pinnedToMenuBar: [], display: DEFAULT_DISPLAY };
  }
  try {
    const raw = store.load();
    if (!raw) {
      return { items: DEFAULT_CONTROL_LAYOUT, pinnedToMenuBar: [], display: DEFAULT_DISPLAY };
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const rawItems = Array.isArray(parsed.items) ? parsed.items : null;
    const items: PlacedControl[] = [];
    if (rawItems) {
      for (const entry of rawItems) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        const controlId = typeof rec.controlId === 'string' ? rec.controlId : '';
        const instanceId = typeof rec.instanceId === 'string' ? rec.instanceId : '';
        const size = rec.size as ControlSize;
        const def = CONTROL_BY_ID.get(controlId);
        if (def && instanceId && def.supportedSizes.includes(size)) {
          items.push({ instanceId, controlId, size });
        }
      }
    }
    const pinned = Array.isArray(parsed.pinnedToMenuBar)
      ? parsed.pinnedToMenuBar.filter(
          (id): id is string => typeof id === 'string' && CONTROL_BY_ID.has(id),
        )
      : [];
    const disp = (parsed.display ?? {}) as Record<string, unknown>;
    const display: DisplayEffectsState = {
      ...DEFAULT_DISPLAY,
      nightShift: disp.nightShift === true,
      trueTone: disp.trueTone !== false,
      stageManager: disp.stageManager === true,
      airdrop:
        disp.airdrop === 'off' || disp.airdrop === 'contacts' || disp.airdrop === 'everyone'
          ? disp.airdrop
          : 'contacts',
      keyboardBrightness:
        typeof disp.keyboardBrightness === 'number'
          ? Math.max(0, Math.min(100, disp.keyboardBrightness))
          : 65,
    };
    return {
      items: items.length > 0 ? items : DEFAULT_CONTROL_LAYOUT,
      pinnedToMenuBar: pinned,
      display,
    };
  } catch {
    return { items: DEFAULT_CONTROL_LAYOUT, pinnedToMenuBar: [], display: DEFAULT_DISPLAY };
  }
}

/**
 * Persistent state manager for the macOS 26 Tahoe Floating Control Center, Edit Controls gallery,
 * pinned Menu Bar controls, Display effects, Accessibility toggles, Background Sounds, and Voice Memos.
 */
export class ControlCenterStore {
  private readonly store?: StorePort;
  private readonly listeners = new Set<() => void>();
  private readonly ambient = new AmbientSoundEngine();
  private readonly voiceRecorder = new QuickVoiceMemoRecorder();
  private seq = 1;
  private current: ControlCenterState;

  constructor(store?: StorePort) {
    this.store = store;
    const loaded = loadPersistedLayout(store);
    this.current = {
      items: loaded.items,
      pinnedToMenuBar: loaded.pinnedToMenuBar,
      editMode: false,
      display: loaded.display,
      accessibility: DEFAULT_ACCESSIBILITY,
      nowPlaying: { playing: false, title: 'Not Playing', artist: '', trackIndex: 0 },
      voiceMemo: {
        recording: false,
        startedAt: null,
        lastUrl: null,
        lastDurationSec: 0,
        error: null,
      },
    };
  }

  readonly state = (): ControlCenterState => this.current;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  setEditMode(editMode: boolean): void {
    if (this.current.editMode !== editMode) this.set({ editMode });
  }

  addControl(
    controlId: string,
    preferredSize?: ControlSize,
    atIndex?: number,
  ): PlacedControl | null {
    const def = CONTROL_BY_ID.get(controlId);
    if (!def) return null;
    const size =
      preferredSize && def.supportedSizes.includes(preferredSize) ? preferredSize : def.defaultSize;
    const created: PlacedControl = {
      instanceId: `cc-${controlId}-${Date.now().toString(36)}-${this.seq++}`,
      controlId,
      size,
    };
    const next = [...this.current.items];
    if (atIndex !== undefined && atIndex >= 0 && atIndex <= next.length) {
      next.splice(atIndex, 0, created);
    } else {
      next.push(created);
    }
    this.set({ items: next }, true);
    return created;
  }

  removeControl(instanceId: string): void {
    const next = this.current.items.filter((i) => i.instanceId !== instanceId);
    if (next.length !== this.current.items.length) this.set({ items: next }, true);
  }

  resizeControl(instanceId: string, nextSize?: ControlSize): void {
    const next = this.current.items.map((item) => {
      if (item.instanceId !== instanceId) return item;
      const def = CONTROL_BY_ID.get(item.controlId);
      if (!def || def.supportedSizes.length <= 1) return item;
      const size =
        nextSize && def.supportedSizes.includes(nextSize)
          ? nextSize
          : def.supportedSizes[
              (def.supportedSizes.indexOf(item.size) + 1) % def.supportedSizes.length
            ]!;
      return { ...item, size };
    });
    this.set({ items: next }, true);
  }

  moveControl(instanceId: string, toIndex: number): void {
    const fromIndex = this.current.items.findIndex((i) => i.instanceId === instanceId);
    if (fromIndex < 0) return;
    const clamped = Math.max(0, Math.min(this.current.items.length - 1, toIndex));
    if (fromIndex === clamped) return;
    const next = [...this.current.items];
    const [moved] = next.splice(fromIndex, 1);
    if (!moved) return;
    next.splice(clamped, 0, moved);
    this.set({ items: next }, true);
  }

  togglePinToMenuBar(controlId: string): void {
    if (!CONTROL_BY_ID.has(controlId)) return;
    const exists = this.current.pinnedToMenuBar.includes(controlId);
    const pinnedToMenuBar = exists
      ? this.current.pinnedToMenuBar.filter((id) => id !== controlId)
      : [...this.current.pinnedToMenuBar, controlId];
    this.set({ pinnedToMenuBar }, true);
  }

  resetLayout(): void {
    this.set({ items: DEFAULT_CONTROL_LAYOUT, pinnedToMenuBar: [] }, true);
  }

  setDisplayEffect<K extends keyof DisplayEffectsState>(
    key: K,
    value: DisplayEffectsState[K],
  ): void {
    this.set({ display: { ...this.current.display, [key]: value } }, true);
  }

  cycleAirDrop(): void {
    const order: readonly AirDropMode[] = ['off', 'contacts', 'everyone'];
    const idx = order.indexOf(this.current.display.airdrop);
    this.setDisplayEffect('airdrop', order[(idx + 1) % order.length]!);
  }

  toggleAccessibility(key: keyof AccessibilityControlsState): boolean {
    if (key === 'backgroundSoundKind') return false;
    const nextVal = !this.current.accessibility[key];
    const nextAcc: AccessibilityControlsState = { ...this.current.accessibility, [key]: nextVal };
    if (key === 'backgroundSounds') {
      if (nextVal) this.ambient.start(nextAcc.backgroundSoundKind);
      else this.ambient.stop();
    }
    this.set({ accessibility: nextAcc });
    return nextVal;
  }

  setBackgroundSoundKind(kind: BackgroundSoundKind): void {
    const nextAcc = { ...this.current.accessibility, backgroundSoundKind: kind };
    if (nextAcc.backgroundSounds) this.ambient.start(kind);
    this.set({ accessibility: nextAcc });
  }

  toggleNowPlaying(): void {
    const { playing, trackIndex } = this.current.nowPlaying;
    const nextIdx = trackIndex === 0 ? 1 : trackIndex;
    const track = DEMO_TRACKS[nextIdx]!;
    this.set({
      nowPlaying: {
        playing: !playing,
        title: track.title,
        artist: track.artist,
        trackIndex: nextIdx,
      },
    });
  }

  stepNowPlaying(delta: 1 | -1): void {
    const playable = DEMO_TRACKS.length - 1;
    const base = this.current.nowPlaying.trackIndex || 1;
    const nextIdx = ((base - 1 + delta + playable) % playable) + 1;
    const track = DEMO_TRACKS[nextIdx]!;
    this.set({
      nowPlaying: {
        playing: true,
        title: track.title,
        artist: track.artist,
        trackIndex: nextIdx,
      },
    });
  }

  async toggleVoiceMemo(): Promise<void> {
    if (this.current.voiceMemo.recording) {
      const done = await this.voiceRecorder.stop();
      this.set({
        voiceMemo: {
          recording: false,
          startedAt: null,
          lastUrl: done?.url ?? this.current.voiceMemo.lastUrl,
          lastDurationSec: done?.durationSec ?? 0,
          error: null,
        },
      });
      return;
    }
    try {
      await this.voiceRecorder.start();
      this.set({
        voiceMemo: {
          ...this.current.voiceMemo,
          recording: true,
          startedAt: Date.now(),
          error: null,
        },
      });
    } catch (error) {
      this.set({
        voiceMemo: {
          ...this.current.voiceMemo,
          recording: false,
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }

  dispose(): void {
    this.ambient.stop();
    this.voiceRecorder.cancel();
    this.listeners.clear();
  }

  private set(patch: Partial<ControlCenterState>, persist = false): void {
    this.current = { ...this.current, ...patch };
    if (persist && this.store) {
      try {
        this.store.save(
          JSON.stringify(
            {
              items: this.current.items,
              pinnedToMenuBar: this.current.pinnedToMenuBar,
              display: this.current.display,
            },
            null,
            2,
          ),
        );
      } catch {
        // Ignore storage write error.
      }
    }
    for (const listener of this.listeners) listener();
  }
}
