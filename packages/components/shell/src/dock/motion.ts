/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostMotionLayerHandle } from '@kgx/host';
import { createSpring, scheduleAfterSpringTick } from '@kgx/ui';
import { DOCK, placeSlots, rowWidth, type DockPlaces, type DockSlot } from './geometry.js';

type Spring = ReturnType<typeof createSpring>;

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

  /** The layer with this name: a slot's id, `dot:` and its id, `tray` or `label`. */
  layer(name: string): (handle: HostMotionLayerHandle | null) => void {
    const known = this.refs.get(name);
    if (known) return known;
    const ref = (handle: HostMotionLayerHandle | null): void => {
      if (handle) this.layers.set(name, handle);
      else this.layers.delete(name);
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
  point(x: number): void {
    this.pointer = x;
    if (this.swell.target !== 1) this.swell.set(1);
    this.paint();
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

  private readonly paint = (): void => {
    const large = this.held !== null || this.swell.target !== 0 || this.swell.value !== 0;
    if (large !== this.large) {
      this.large = large;
      this.onLarge(large);
    }
    const { slots, tile, drawn, paddingX, gap } = this.shape;
    const { places, left, right } = this.places();
    let start = 0;
    slots.forEach(({ id, width }, index) => {
      const place = places[index];
      const rest = start + width / 2;
      start += width + gap;
      if (!place) return;
      const held = this.held?.id === id ? this.held : null;
      const x = held ? held.x - rest : place.x - rest + (this.shifts.get(id)?.spring.value ?? 0);
      const y = held ? held.y : (-(place.scale - 1) * tile) / 2;
      this.layers.get(id)?.set({ x, y, scale: place.scale / drawn });
      this.layers.get(`dot:${id}`)?.set({ x, opacity: held ? 0 : 1 });
      this.layers.get(`label:${id}`)?.set({ x, y: -(place.scale - 1) * tile });
    });
    const full = rowWidth(slots, gap);
    this.layers
      .get('tray')
      ?.set({ x: left, width: Math.max(0, right - left || full) + paddingX * 2 });
  };
}
