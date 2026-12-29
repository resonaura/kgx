/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Triple } from '../../core/color/matrix.js';
import type { ScreenPicture, ScreenPoint, ScreenPort } from '../../core/screen/port.js';
import type { StorePort } from '../../core/ports.js';
import { createValue, type Value } from '../../core/value.js';
import type { Said } from '../../locale/phrase.js';
import {
  APERTURES,
  areaAround,
  copied,
  FORMS,
  meanOf,
  METER_SPACES,
  partsIn,
  sideOf,
  ZOOMS,
  type Form,
  type MeterSpace,
  type Zoom,
} from './color.js';

export interface MeterLook {
  readonly space: MeterSpace;
  readonly form: Form;
  readonly aperture: number;
  readonly zoom: Zoom;
  readonly location: boolean;
  /** Also while the pointer rests, for what moves below it. */
  readonly live: boolean;
  /** Stays in front of the other windows. */
  readonly above: boolean;
  readonly clear: boolean;
  /** The pixel that an axis is held at. */
  readonly lockX: number | null;
  readonly lockY: number | null;
  readonly trouble: Said | null;
}
export interface Reading {
  readonly at: ScreenPoint;
  readonly picture: ScreenPicture;
  /** In the space of the screen. Null beyond its edge. */
  readonly color: Triple | null;
}
export interface MeterHost {
  readonly copy: (text: string) => void;
  /** Left out where a picture cannot be copied. */
  readonly copyPicture?: (color: Triple) => Promise<void>;
  /** Keeps the window in front of the others. */
  readonly above?: (on: boolean) => void;
}

const FIRST: MeterLook = {
  space: 'native',
  form: 'decimal',
  aperture: 1,
  zoom: 8,
  location: false,
  live: true,
  above: true,
  clear: false,
  lockX: null,
  lockY: null,
  trouble: null,
};
/** Reading takes a part of a frame, so that it is not done in each of them. */
const MOVING = 50;
const RESTING = 250;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const oneOf = <T>(all: readonly T[], value: unknown, or: T): T =>
  all.find((one) => one === value) ?? or;
const flag = (value: unknown, or: boolean): boolean => (typeof value === 'boolean' ? value : or);

/** What a system says of its own is told as it is. */
const said = (error: unknown): Said =>
  error instanceof Error && error.message ? error.message : String(error);

function kept(text: string | null): MeterLook {
  if (text === null) return FIRST;
  let found: unknown;
  try {
    found = JSON.parse(text);
  } catch {
    // What is not readable is as if nothing were kept.
    return FIRST;
  }
  if (!isRecord(found)) return FIRST;
  return {
    ...FIRST,
    space: oneOf(METER_SPACES, found.space, FIRST.space),
    form: oneOf(FORMS, found.form, FIRST.form),
    aperture: oneOf<number>(APERTURES, found.aperture, FIRST.aperture),
    zoom: oneOf(ZOOMS, found.zoom, FIRST.zoom),
    location: flag(found.location, FIRST.location),
    live: flag(found.live, FIRST.live),
    above: flag(found.above, FIRST.above),
    clear: flag(found.clear, FIRST.clear),
  };
}

export class MeterSession {
  readonly view: Value<MeterLook>;
  readonly reading = createValue<Reading | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private last = { x: -1, y: -1, when: 0 };

  constructor(
    readonly screen: ScreenPort,
    readonly host: MeterHost,
    private readonly store?: StorePort,
  ) {
    this.view = createValue(kept(store?.load() ?? null));
  }

  set(patch: Partial<MeterLook>): void {
    this.view.set((was) => ({ ...was, ...patch }));
    const { trouble: _, lockX: __, lockY: ___, ...rest } = this.view.state();
    this.store?.save(JSON.stringify(rest));
    if ('above' in patch) this.host.above?.(this.view.state().above);
    this.last.when = 0;
  }
  readonly attempt = (work: () => Promise<unknown>): void => {
    this.set({ trouble: null });
    work().catch((error: unknown) => this.set({ trouble: said(error) }));
  };

  /** Where it looks: where the pointer is, but for an axis that is held. */
  get place(): ScreenPoint | null {
    const { lockX, lockY } = this.view.state();
    const at = this.screen.pointer?.() ?? this.reading.state()?.at ?? this.middle;
    return { x: lockX ?? at.x, y: lockY ?? at.y };
  }
  private get middle(): ScreenPoint {
    const { width, height } = this.screen.state();
    return { x: Math.floor(width / 2), y: Math.floor(height / 2) };
  }

  async sample(now = Date.now()): Promise<void> {
    const { live, zoom, aperture } = this.view.state();
    if (this.screen.state().access !== 'open') return;
    const at = this.place;
    if (!at) return;
    const moved = at.x !== this.last.x || at.y !== this.last.y || this.last.when === 0;
    if (!moved && (!live || now - this.last.when < RESTING)) return;
    this.last = { ...at, when: now };
    const picture = await this.screen.read(areaAround(at, sideOf(zoom)));
    if (!picture) return;
    const color = meanOf(picture, aperture, this.screen.state().space);
    this.reading.set(() => ({ at, picture, color }));
  }

  /** Looks at the screen until it is told to stop. */
  start(): () => void {
    this.running = true;
    this.host.above?.(this.view.state().above);
    const next = (): void => {
      if (!this.running) return;
      this.timer = setTimeout(() => {
        this.sample()
          .catch((error: unknown) => this.view.set((was) => ({ ...was, trouble: said(error) })))
          .finally(next);
      }, MOVING);
    };
    next();
    return () => {
      this.running = false;
      clearTimeout(this.timer);
      this.screen.release();
    };
  }

  /** The numbers of the colour in the space that the person has chosen. */
  get parts(): Triple | null {
    const color = this.reading.state()?.color;
    return color ? partsIn(color, this.screen.state().space, this.view.state().space) : null;
  }

  lock(axis: 'x' | 'y' | 'both'): void {
    const { lockX, lockY } = this.view.state();
    const at = this.place;
    if (!at) return;
    if (axis === 'x') this.set({ lockX: lockX === null ? at.x : null });
    else if (axis === 'y') this.set({ lockY: lockY === null ? at.y : null });
    else {
      const held = lockX !== null && lockY !== null;
      this.set(held ? { lockX: null, lockY: null } : { lockX: at.x, lockY: at.y });
    }
  }
  /** Moves what is held by whole pixels: a hand is not that steady. */
  nudge(x: number, y: number): boolean {
    const { lockX, lockY } = this.view.state();
    const { width, height } = this.screen.state();
    const within = (value: number, most: number): number => Math.min(most - 1, Math.max(0, value));
    const free = !this.screen.pointer;
    const at = this.place;
    if (!at || ((lockX === null || x === 0) && (lockY === null || y === 0) && !free)) return false;
    this.set({
      ...(lockX !== null || free ? { lockX: within(at.x + x, width) } : {}),
      ...(lockY !== null || free ? { lockY: within(at.y + y, height) } : {}),
    });
    return true;
  }

  /** The system lets the person choose a colour; it is then shown as one that was read. */
  async pick(): Promise<void> {
    const color = await this.screen.pick?.();
    if (!color) return;
    const pixels = new Uint8ClampedArray([...color.map((one) => Math.round(one * 255)), 255]);
    const { space } = this.screen.state();
    this.reading.set(() => ({
      at: { x: 0, y: 0 },
      picture: { width: 1, height: 1, pixels },
      color: partsIn(color, 'srgb', space),
    }));
  }

  copyText(): void {
    const { space, form } = this.view.state();
    const { parts } = this;
    if (parts) this.host.copy(copied(parts, space, form));
  }
  async copyPicture(): Promise<void> {
    const color = this.reading.state()?.color;
    if (color) await this.host.copyPicture?.(partsIn(color, this.screen.state().space, 'srgb'));
  }
}
