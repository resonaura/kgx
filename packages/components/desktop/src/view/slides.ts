/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostMotionLayerHandle, HostSurfaceWheelEvent } from '@kgx/host';
import { createSpring } from '@kgx/ui';
import { rowOf, spacesOf, switchSpace, type DesktopState } from '@kgx/spaces';
import type { DesktopShell } from '../core/shell.js';

interface Move {
  readonly from: string;
  readonly to: string;
  readonly by: 1 | -1;
}

/** Between two desktops as they pass, in points. */
const SEAM = 24;
/** Fingers that have not moved for so long have left the pad. */
const REST_MS = 90;
/** How far, of the width, a swipe has to go to change the desktop. */
const ENOUGH = 0.3;

type Layer = (handle: HostMotionLayerHandle | null) => void;

/** One screen, whose desktops follow the fingers and settle with a spring. */
class Slide {
  move: Move | null = null;
  current = '';
  ids: readonly string[] = [];
  width = 1;
  private readonly handles = new Map<string, Set<HostMotionLayerHandle>>();
  private readonly spring;
  private rest: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly shell: DesktopShell,
    private readonly still: () => boolean,
    private readonly changed: () => void,
  ) {
    this.spring = createSpring(0, 210, 27, () => this.paint(), still);
  }

  sync(desktop: DesktopState, screen: string, width: number): void {
    const row = rowOf(desktop, screen);
    const current = desktop.current[row] ?? '';
    this.ids = spacesOf(desktop, row).map(({ id }) => id);
    this.width = width;
    if (current === this.current) return;
    const [a, b] = [this.ids.indexOf(this.current), this.ids.indexOf(current)];
    const previous = this.current;
    this.current = current;
    if (this.move?.to !== current) {
      this.move =
        a < 0 || b < 0 || this.still() ? null : { from: previous, to: current, by: b > a ? 1 : -1 };
      this.spring.set(0, true);
    }
    if (this.move) this.spring.set(1);
    this.paint();
    this.changed();
  }

  layer(space: string): Layer {
    const handles = this.handles.get(space) ?? new Set();
    this.handles.set(space, handles);
    let mine: HostMotionLayerHandle | null = null;
    return (handle) => {
      if (mine) handles.delete(mine);
      mine = handle;
      if (!handle) return;
      handles.add(handle);
      handle.set({ x: this.offset(space) });
    };
  }

  pan(dx: number, wheel = false): void {
    if (!dx) return;
    clearTimeout(this.rest);
    this.rest = undefined;
    if (!this.move) {
      const by = dx > 0 ? 1 : -1;
      const to = this.ids[this.ids.indexOf(this.current) + by];
      if (to === undefined) return;
      // A completed transition leaves the spring at one. Start the next contact at rest.
      this.spring.set(0, true);
      this.move = { from: this.current, to, by };
      this.changed();
    }
    const { move } = this;
    // What still rolls after the desktop has changed is not a new swipe.
    if (move.to === this.current) return;
    const progress = this.spring.value + (dx * move.by) / this.width;
    this.spring.set(Math.max(0, Math.min(1, progress)), true);
    if (wheel) this.rest = setTimeout(() => this.finish(false), REST_MS);
  }

  finish(cancelled: boolean): void {
    clearTimeout(this.rest);
    this.rest = undefined;
    const { move } = this;
    if (!move || move.to === this.current) return;
    if (!cancelled && this.spring.value > ENOUGH)
      this.shell.act((state) => switchSpace(state, move.to));
    else {
      this.spring.set(0);
      this.paint();
    }
  }

  stop(): void {
    clearTimeout(this.rest);
    this.spring.stop();
  }

  private offset(space: string): number {
    const { move } = this;
    if (!move) return 0;
    const step = (this.width + SEAM) * move.by;
    if (space === move.to) return step * (1 - this.spring.value);
    return space === move.from ? -step * this.spring.value : 0;
  }

  private paint(): void {
    for (const [space, handles] of this.handles) {
      for (const handle of handles) handle.set({ x: this.offset(space) });
    }
    const { move, spring } = this;
    if (!move) return;
    const there = move.to === this.current;
    if (spring.target !== (there ? 1 : 0) || Math.abs(spring.value - spring.target) > 0.0015)
      return;
    if (!there && this.rest !== undefined && spring.value > 0) return;
    this.move = null;
    this.changed();
  }
}

/** What each screen shows while its desktops change. */
/** Of a window that stays where it is while desktops pass. A layer that comes and goes would make
 * the host build the window anew, in the middle of a drag. */
export const RESTING: Layer = (handle) => handle?.set({ x: 0 });

export class Slides {
  still = false;
  private readonly slides = new Map<string, Slide>();
  private readonly layers = new Map<string, Layer>();
  private readonly listeners = new Set<() => void>();
  private version = 0;

  constructor(private readonly shell: DesktopShell) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly snapshot = (): number => this.version;

  sync(desktop: DesktopState): void {
    for (const { id, frame } of desktop.screens) this.slide(id).sync(desktop, id, frame.width);
  }

  /** The desktops to draw: the one in view, and the one that comes or goes. */
  shown(desktop: DesktopState, screen: string): readonly string[] {
    const current = desktop.current[rowOf(desktop, screen)] ?? '';
    const move = this.slides.get(screen)?.move;
    return move ? [...new Set([move.from, move.to, current])] : [current];
  }

  /** The same function for the same desktop on every render. */
  layer(key: string, screen: string, space: string): Layer {
    const name = `${key}/${screen}/${space}`;
    const known = this.layers.get(name);
    if (known) return known;
    const layer = this.slide(screen).layer(space);
    this.layers.set(name, layer);
    return layer;
  }

  wheel(screen: string, event: HostSurfaceWheelEvent): void {
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    event.preventDefault();
    this.slide(screen).pan(event.deltaX, true);
  }

  pan(screen: string, dx: number): void {
    this.slide(screen).pan(dx);
  }

  finish(screen: string, cancelled: boolean): void {
    this.slide(screen).finish(cancelled);
  }

  stop(): void {
    for (const slide of this.slides.values()) slide.stop();
  }

  private slide(screen: string): Slide {
    const known = this.slides.get(screen);
    if (known) return known;
    const made = new Slide(
      this.shell,
      () => this.still,
      () => {
        this.version += 1;
        for (const listener of this.listeners) listener();
      },
    );
    this.slides.set(screen, made);
    return made;
  }
}
