/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostMotionLayerHandle } from '@kgx/host';
import { createSpring, scheduleAfterSpringTick } from '@kgx/ui';
import { DOCK, placeSlots, rowWidth, type DockPlaces, type DockSlot } from './geometry.js';

type Spring = ReturnType<typeof createSpring>;

interface Plate {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

interface Shift {
  readonly spring: Spring;
  rest: number;
}

/** Critically damped at 42 rad/s: the dock is at the hand in about a tenth of a second. */
const STIFFNESS = 42 * 42;
const DAMPING = 84;

export interface DockShape {
  readonly slots: readonly DockSlot[];
  readonly tile: number;
  readonly gap: number;
  readonly paddingX: number;
  readonly max: number;
  /** How much larger than at rest the tiles are laid out now. */
  readonly drawn: number;
  /** Publish the initial geometry even before the native plates subscribe. */
  readonly publishPlates?: boolean;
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

  readonly readPlates = (): ReadonlyMap<string, Plate> => this.plates;
  readonly subscribePlates = (listener: () => void): (() => void) => {
    this.plateListeners.add(listener);
    return () => this.plateListeners.delete(listener);
  };

  readonly readHover = (): string | null => this.hovered;
  readonly subscribeHover = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  hover(id: string | null): void {
    if (this.hovered === id) return;
    this.hovered = id;
    for (const listener of this.listeners) listener();
  }

  private held: { readonly id: string; x: number; y: number } | null = null;
  private readonly layers = new Map<string, HostMotionLayerHandle>();
  private readonly refs = new Map<string, (handle: HostMotionLayerHandle | null) => void>();
  private readonly shifts = new Map<string, Shift>();
  private readonly swell: Spring;
  private readonly still: () => boolean;
  private large = false;
  private placing = false;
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
      if (!handle) {
        this.layers.delete(name);
        return;
      }
      this.layers.set(name, handle);
      // The caption can move to a different tile without another render of the row.
      const offset = this.labels.get(name);
      if (offset) handle.set(offset);
    };
    this.refs.set(name, ref);
    return ref;
  }

  update(shape: DockShape): void {
    this.shape = shape;
    const ids = new Set(shape.slots.map(({ id }) => id));
    for (const [id, { spring }] of this.shifts) {
      if (ids.has(id)) continue;
      spring.stop();
      this.shifts.delete(id);
      this.labels.delete(`label:${id}`);
      for (const name of [id, `label:${id}`, `dot:${id}`, `plate:${id}`]) this.refs.delete(name);
    }
    let start = 0;
    for (const { id, width } of shape.slots) {
      const rest = start + width / 2;
      const shift = this.shifts.get(id);
      if (!shift) {
        const spring = createSpring(0, 420, 38, this.onSpring, this.still);
        this.shifts.set(id, { spring, rest });
      } else if (shift.rest !== rest) {
        const from = shift.spring.value + shift.rest - rest;
        shift.rest = rest;
        this.slide(shift.spring, from);
      }
      start += width + shape.gap;
    }
    this.paint();
  }

  /** `x` counts from the left end of the row. */
  point(x: number): DockPlaces {
    if (x === this.pointer && this.swell.target === 1 && this.last) return this.last;
    this.pointer = x;
    if (this.swell.target !== 1) this.swell.set(1);
    return this.paint();
  }

  rest(): void {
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
    this.swell.stop();
    for (const { spring } of this.shifts.values()) spring.stop();
  }

  places(): DockPlaces {
    const { slots, gap, max, tile } = this.shape;
    const strength = this.held ? 0 : this.swell.value;
    return placeSlots(slots, this.pointer, strength, { gap, max, reach: DOCK.reach * tile });
  }

  private readonly paint = (): DockPlaces => {
    const large = this.held !== null || this.swell.target !== 0 || this.swell.value !== 0;
    if (large !== this.large) {
      this.large = large;
      this.onLarge(large);
    }
    const { slots, tile, drawn, paddingX, gap } = this.shape;
    const layout = this.places();
    this.last = layout;
    const { places, left, right } = layout;
    const plates = this.shape.publishPlates ? new Map<string, Plate>() : null;
    let changed = false;
    let start = 0;
    slots.forEach(({ id, width }, index) => {
      const place = places[index];
      const rest = start + width / 2;
      start += width + gap;
      if (!place) return;
      const held = this.held?.id === id ? this.held : null;
      const x = held ? held.x - rest : place.x - rest + (this.shifts.get(id)?.spring.value ?? 0);
      const y = held ? held.y : ((1 - place.scale) * tile) / 2;
      const transform = { x, y, scale: place.scale / drawn };
      this.layers.get(id)?.set(transform);
      this.layers.get(`plate:${id}`)?.set(transform);
      if (plates) {
        const previous = this.plates.get(id);
        const size = tile * place.scale;
        if (previous && previous.x === x && previous.y === y && previous.size === size) {
          plates.set(id, previous);
        } else {
          plates.set(id, { x, y, size });
          changed = true;
        }
      }
      this.layers.get(`dot:${id}`)?.set({ x, opacity: held ? 0 : 1 });
      const label = `label:${id}`;
      const offset = { x, y: -(place.scale - 1) * tile };
      this.labels.set(label, offset);
      this.layers.get(label)?.set(offset);
    });
    const full = rowWidth(slots, gap);
    this.layers
      .get('tray')
      ?.set({ x: left, width: Math.max(0, right - left || full) + paddingX * 2 });
    if (plates && (changed || plates.size !== this.plates.size)) {
      this.plates = plates;
      for (const listener of this.plateListeners) listener();
    }
    return layout;
  };
}
