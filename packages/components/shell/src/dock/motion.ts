/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostMotionLayerHandle } from '@kgx/host';
import { createSpring, scheduleAfterSpringTick } from '@kgx/ui';
import {
  DOCK,
  placeSlots,
  rowWidth,
  turned,
  type DockPlaces,
  type DockSide,
  type DockSlot,
} from './geometry.js';

type Spring = ReturnType<typeof createSpring>;

interface Plate {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

interface WrittenLayer {
  x?: number;
  y?: number;
  scale?: number;
  width?: number;
  height?: number;
  opacity?: number;
}

const sameNum = (a: number | undefined, b: number | undefined): boolean =>
  a === b || (a !== undefined && b !== undefined && Math.abs(a - b) < 1e-5);

const sameLayer = (a: WrittenLayer | undefined, b: WrittenLayer): boolean =>
  a !== undefined &&
  sameNum(a.x, b.x) &&
  sameNum(a.y, b.y) &&
  sameNum(a.scale, b.scale) &&
  sameNum(a.width, b.width) &&
  sameNum(a.height, b.height) &&
  sameNum(a.opacity, b.opacity);

interface Shift {
  readonly spring: Spring;
  rest: number;
}

/** Critically damped at 42 rad/s: the dock is at the hand in about a tenth of a second. */
const STIFFNESS = 42 * 42;
const DAMPING = 84;

// Time in milliseconds. A launch that completes in mid-air still gets to land.
const FLIGHT = 510;
const REBOUND = 160;
const PERIOD = 920;
const arc = (t: number) => 4 * t * (1 - t);
function lift(elapsed: number, tile: number): number {
  const phase = elapsed % PERIOD;
  const peak = Math.min(36, tile * 0.6);
  if (phase < FLIGHT) return peak * arc(phase / FLIGHT);
  if (phase < FLIGHT + REBOUND) return peak * 0.1 * arc((phase - FLIGHT) / REBOUND);
  return 0;
}

export interface DockWatchPlace {
  readonly id: string;
  readonly onChange: (offset: {
    readonly x: number;
    readonly y: number;
    readonly size: number;
  }) => void;
}

export interface DockShape {
  /** The bottom, when it does not say. */
  readonly side?: DockSide;
  readonly slots: readonly DockSlot[];
  readonly tile: number;
  readonly gap: number;
  readonly paddingX: number;
  readonly max: number;
  /** How much larger than at rest the tiles are laid out now. */
  readonly drawn: number;
  /** Publish the initial geometry even before the native plates subscribe. */
  readonly publishPlates?: boolean;
  /** Restrict published plate offsets to these glass-plated tile ids (avoids spurious React re-renders). */
  readonly plateIds?: ReadonlySet<string>;
  /** Optional live magnification observer for a single tile (e.g. adaptive Trash foreground). */
  readonly watchPlace?: DockWatchPlace;
}

/**
 * Moves the tiles of a dock without rendering them again. While the pointer is there a tile is laid
 * out at its largest size and shown smaller, so that it is sharp when it grows. At rest it has its
 * own size: a scaled tile is a layer, and an engine pays for each layer in every frame.
 */
export class DockMotion {
  private shape: DockShape = {
    slots: [],
    tile: DOCK.tile,
    gap: DOCK.gap,
    paddingX: 0,
    max: 1,
    drawn: 1,
  };
  private pointer = 0;
  private hovered: string | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly labels = new Map<string, { x: number; y: number }>();
  private last: DockPlaces | undefined;
  private plates = new Map<string, Plate>();
  private readonly plateListeners = new Set<() => void>();
  private lastWatched: Plate | undefined;

  readonly readPlates = (): ReadonlyMap<string, Plate> => this.plates;
  readonly subscribePlates = (listener: () => void): (() => void) => {
    this.plateListeners.add(listener);
    return () => this.plateListeners.delete(listener);
  };

  readonly readHover = (): string | null => this.hovered;
  readonly readLabelOffset = (id: string): { readonly x: number; readonly y: number } =>
    this.labels.get(`label:${id}`) ?? { x: 0, y: 0 };
  readonly subscribeHover = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  hover(id: string | null): void {
    if (this.locked && id !== null) return;
    if (this.hovered === id) return;
    this.hovered = id;
    for (const listener of this.listeners) listener();
  }

  private held: { readonly id: string; x: number; y: number } | null = null;
  private readonly layers = new Map<string, HostMotionLayerHandle>();
  private readonly written = new Map<string, WrittenLayer>();
  private readonly refs = new Map<string, (handle: HostMotionLayerHandle | null) => void>();
  private readonly shifts = new Map<string, Shift>();
  private readonly jumps = new Map<string, { start: number; end: number }>();
  private cancelJumpFrame?: () => void;
  private readonly swell: Spring;
  private readonly still: () => boolean;
  private large = false;
  private placing = false;
  private locked = false;
  private readonly onLarge: (large: boolean) => void;

  constructor(still: () => boolean, onLarge: (large: boolean) => void) {
    this.still = still;
    this.onLarge = onLarge;
    this.swell = createSpring(0, STIFFNESS, DAMPING, this.onSpring, still);
  }

  // Every spring in the row advances before the host sees the new positions.
  private readonly onSpring = (): void => {
    if (!this.placing) scheduleAfterSpringTick(this.paint);
  };

  /** Seeding a shift calls back synchronously. The caller paints the finished row. */
  private slide(spring: Spring, from: number): void {
    this.placing = true;
    try {
      spring.set(from, true);
      spring.set(0);
    } finally {
      this.placing = false;
    }
  }

  /** Stable refs for the tray and each tile, dot, plate and label. */
  layer(name: string): (handle: HostMotionLayerHandle | null) => void {
    const known = this.refs.get(name);
    if (known) return known;
    const ref = (handle: HostMotionLayerHandle | null): void => {
      this.written.delete(name);
      if (!handle) {
        this.layers.delete(name);
        return;
      }
      this.layers.set(name, handle);
      // The caption can move to a different tile without another render of the row.
      const offset = this.labels.get(name);
      if (offset) this.writeLayer(name, offset);
    };
    this.refs.set(name, ref);
    return ref;
  }

  private writeLayer(name: string, values: WrittenLayer): void {
    const handle = this.layers.get(name);
    if (!handle) return;
    if (sameLayer(this.written.get(name), values)) return;
    this.written.set(name, values);
    handle.set(values);
  }

  update(shape: DockShape, items: readonly { id: string; bouncing?: boolean }[] = []): void {
    const resized = this.shape.slots.length > 0 && Math.abs(shape.tile - this.shape.tile) > 1e-4;
    this.shape = shape;
    const ids = new Set(shape.slots.map(({ id }) => id));
    const now = performance.now();
    const launching = new Set(items.filter((item) => item.bouncing).map((item) => item.id));
    for (const [id, jump] of this.jumps) {
      if (!ids.has(id) || this.still()) this.jumps.delete(id);
      else if (!launching.has(id) && jump.end === Infinity) {
        jump.end = now - ((now - jump.start) % PERIOD) + FLIGHT + REBOUND;
      }
    }
    if (!this.still()) {
      for (const id of launching) {
        const jump = this.jumps.get(id);
        if (jump) jump.end = Infinity;
        else this.jumps.set(id, { start: now, end: Infinity });
      }
    }
    this.scheduleJump();
    for (const [id, { spring }] of this.shifts) {
      if (ids.has(id)) continue;
      spring.stop();
      this.shifts.delete(id);
      this.labels.delete(`label:${id}`);
      for (const name of [id, `label:${id}`, `dot:${id}`, `plate:${id}`]) {
        this.refs.delete(name);
        this.written.delete(name);
      }
    }
    let start = 0;
    let shifted = false;
    for (const { id, width } of shape.slots) {
      const rest = start + width / 2;
      const shift = this.shifts.get(id);
      if (!shift) {
        const spring = createSpring(0, 420, 38, this.onSpring, this.still);
        this.shifts.set(id, { spring, rest });
        shifted = true;
      } else if (shift.rest !== rest) {
        if (resized) {
          // Resizing the dock must keep icons locked 1:1 to the tray instead of lagging behind a spring.
          this.placing = true;
          try {
            shift.spring.set(0, true);
          } finally {
            this.placing = false;
          }
          shift.rest = rest;
        } else {
          const from = shift.spring.value + shift.rest - rest;
          shift.rest = rest;
          this.slide(shift.spring, from);
        }
        shifted = true;
      }
      start += width + shape.gap;
    }
    if (shifted) this.written.clear();
    this.paint();
  }

  /** `x` counts from the beginning of the row. */
  point(x: number): DockPlaces {
    if (this.locked) return this.last ?? this.places();
    if (x === this.pointer && this.swell.target === 1 && this.last) return this.last;
    this.pointer = x;
    if (this.swell.target !== 1) this.swell.set(1);
    return this.paint();
  }

  /** Keeps current magnification frozen while a tile context menu is open. */
  lock(locked: boolean, inside = true): void {
    this.locked = locked;
    this.hover(null);
    if (!locked && !inside) this.rest();
  }

  rest(): void {
    if (this.locked) return;
    this.hover(null);
    this.swell.set(0);
  }

  hold(id: string, x: number, y: number): void {
    this.held = { id, x, y };
    this.paint();
  }

  /** Lets the held tile go to its place from where it is. */
  release(): void {
    const { held } = this;
    this.held = null;
    if (held) {
      const shift = this.shifts.get(held.id);
      if (shift) this.slide(shift.spring, held.x - shift.rest);
    }
    this.paint();
  }

  dispose(): void {
    this.cancelJumpFrame?.();
    this.cancelJumpFrame = undefined;
    this.jumps.clear();
    this.locked = false;
    this.held = null;
    this.hovered = null;
    this.written.clear();
    this.placing = true;
    try {
      this.swell.set(0, true);
      for (const { spring } of this.shifts.values()) spring.set(0, true);
    } finally {
      this.placing = false;
    }
    this.swell.stop();
    for (const { spring } of this.shifts.values()) spring.stop();
  }

  places(): DockPlaces {
    const { slots, gap, max, tile } = this.shape;
    const strength = this.held ? 0 : this.swell.value;
    return placeSlots(slots, this.pointer, strength, { gap, max, reach: DOCK.reach * tile });
  }

  private scheduleJump(): void {
    if (!this.jumps.size) {
      this.cancelJumpFrame?.();
      this.cancelJumpFrame = undefined;
      return;
    }
    if (this.cancelJumpFrame) return;
    if (typeof globalThis.requestAnimationFrame === 'function') {
      const frame = globalThis.requestAnimationFrame(this.jumpFrame);
      this.cancelJumpFrame = () => globalThis.cancelAnimationFrame(frame);
    } else {
      const timer = setTimeout(this.jumpFrame, 16);
      this.cancelJumpFrame = () => clearTimeout(timer);
    }
  }

  private readonly jumpFrame = (): void => {
    this.cancelJumpFrame = undefined;
    const now = performance.now();
    for (const [id, jump] of this.jumps) {
      if (now >= jump.end || this.still()) this.jumps.delete(id);
    }
    this.paint(this.last);
    this.scheduleJump();
  };

  private readonly paint = (layout = this.places()): DockPlaces => {
    const large = this.held !== null || this.swell.target !== 0 || this.swell.value !== 0;
    if (large !== this.large) {
      this.large = large;
      if (!large && this.hovered !== null) this.hover(null);
      this.onLarge(large);
    }
    const { side = 'bottom', slots, tile, paddingX, gap } = this.shape;
    this.last = layout;
    const now = this.jumps.size ? performance.now() : 0;
    const { places, left, right } = layout;
    const plateIds = this.shape.plateIds;
    const trackPlates = (plateIds && plateIds.size > 0) || this.shape.publishPlates === true;
    const plates = trackPlates ? new Map<string, Plate>() : null;
    let changed = false;
    let start = 0;
    slots.forEach(({ id, width }, index) => {
      const place = places[index];
      const rest = start + width / 2;
      start += width + gap;
      if (!place) return;
      const held = this.held?.id === id ? this.held : null;
      const along = held
        ? held.x - rest
        : place.x - rest + (this.shifts.get(id)?.spring.value ?? 0);
      // Move the centre and the caption by the same screen-space amount. A
      // caption mounted halfway through a jump reads this exact offset too.
      const jump = this.jumps.get(id);
      const rise = jump && !held ? lift(now - jump.start, tile) : 0;
      const { x, y } = turned(side, along, held ? held.y : ((1 - place.scale) * tile) / 2 - rise);
      const size = tile * place.scale;
      const transform = { x, y, scale: place.scale };
      this.writeLayer(id, transform);
      this.writeLayer(`plate:${id}`, transform);
      const watched = this.shape.watchPlace;
      if (watched && id === watched.id) {
        const prev = this.lastWatched;
        if (!prev || !sameNum(prev.x, x) || !sameNum(prev.y, y) || !sameNum(prev.size, size)) {
          const next = { x, y, size };
          this.lastWatched = next;
          watched.onChange(next);
        }
      }
      if (plates && (!plateIds || plateIds.has(id))) {
        // Snap native plate coordinates to half-point (1px at 2x) to prevent micro-oscillation re-renders.
        const qx = plateIds ? Math.round(x * 2) / 2 : x;
        const qy = plateIds ? Math.round(y * 2) / 2 : y;
        const qsize = plateIds ? Math.round(size * 2) / 2 : size;
        const previous = this.plates.get(id);
        if (
          previous &&
          sameNum(previous.x, qx) &&
          sameNum(previous.y, qy) &&
          sameNum(previous.size, qsize)
        ) {
          plates.set(id, previous);
        } else {
          plates.set(id, { x: qx, y: qy, size: qsize });
          changed = true;
        }
      }
      this.writeLayer(`dot:${id}`, { ...turned(side, along, 0), opacity: held ? 0 : 1 });
      const label = `label:${id}`;
      const offset = turned(side, along, -(place.scale - 1) * tile - rise);
      const prevLabel = this.labels.get(label);
      if (!prevLabel || !sameNum(prevLabel.x, offset.x) || !sameNum(prevLabel.y, offset.y)) {
        this.labels.set(label, offset);
        this.writeLayer(label, offset);
      }
    });
    const full = rowWidth(slots, gap);
    const trayX = Math.round(left * 2) / 2;
    const trayW = Math.round((Math.max(0, right - left || full) + paddingX * 2) * 2) / 2;
    this.writeLayer(
      'tray',
      side === 'bottom' ? { x: trayX, width: trayW } : { y: trayX, height: trayW },
    );
    if (plates && (changed || plates.size !== this.plates.size)) {
      this.plates = plates;
      for (const listener of this.plateListeners) listener();
    }
    return layout;
  };
}
