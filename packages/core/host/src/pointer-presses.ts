/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostBoxProps } from './host.js';

const LAYER_ROLES: ReadonlySet<string> = new Set(['alertdialog', 'dialog', 'menu']);

/** Whether a box covers what is around it, as a dialog does. A press in it is not for that. */
export const isLayer = ({
  ariaModal,
  onBackdropPress,
  role,
}: Pick<HostBoxProps, 'ariaModal' | 'onBackdropPress' | 'role'>): boolean =>
  Boolean(ariaModal || onBackdropPress) || (role !== undefined && LAYER_ROLES.has(role));

/** A box that follows the pointer from the time it went down. */
export interface PressSurface {
  /** Something in it, or a layer over it, has the press now. */
  readonly cancel: () => void;
}

export interface PressHearing {
  /** The same for all that hear of one press, such as its event. */
  readonly event: unknown;
  /** The press began in a field or a slider in the surface, which follow the pointer themselves. */
  readonly inField?: boolean;
  /** The surface is a layer, such as a dialog: what is around it is behind it. */
  readonly layer?: boolean;
  /** The surface holds the layer and moves with it, so it is not behind it. */
  readonly frame?: boolean;
  /** What the surface does when the pointer goes down. */
  readonly run: () => void;
}

interface Press {
  readonly event: unknown;
  readonly surfaces: PressSurface[];
  readonly lost: Set<PressSurface>;
  /** The frame of the layer that the press is in has heard of it, and it is the last to do so. */
  framed: boolean;
  owner?: PressSurface;
  closed: boolean;
}

/**
 * Who follows a pressed pointer. A press is heard by the innermost box and then by those around it,
 * and each of them may drag. The first that takes the pointer has it to the end: the boxes around
 * it, and those behind a dialog that it is in, let go. One from inside may still take it from them.
 */
export class PointerPresses {
  private readonly presses = new Map<number, Press>();

  /** Tells a surface of a press. Surfaces are told from the innermost one outwards. */
  hear(
    pointer: number,
    surface: PressSurface,
    { event, frame, inField, layer, run }: PressHearing,
  ): void {
    const press = this.at(pointer, event, surface);
    const late = press.closed && !(frame && !press.framed && !press.owner);
    if (frame) press.framed = true;
    press.surfaces.push(surface);
    if (late) press.lost.add(surface);
    run();
    if (late || (inField && press.owner !== surface)) {
      press.lost.add(surface);
      surface.cancel();
    }
    if (layer) press.closed = true;
  }

  /** The surface takes the pointer. False when something in it has done so before. */
  claim(pointer: number, surface: PressSurface): boolean {
    const press = this.presses.get(pointer);
    if (!press) return true;
    if (press.lost.has(surface)) return false;
    press.owner = surface;
    press.closed = true;
    const around = press.surfaces.slice(press.surfaces.indexOf(surface) + 1);
    for (const outer of around) {
      if (press.lost.has(outer)) continue;
      press.lost.add(outer);
      outer.cancel();
    }
    return true;
  }

  /** Whether the surface has to leave the rest of the press to another. */
  lost(pointer: number, surface: PressSurface): boolean {
    return this.presses.get(pointer)?.lost.has(surface) ?? false;
  }

  private at(pointer: number, event: unknown, surface: PressSurface): Press {
    const known = this.presses.get(pointer);
    if (known && known.event === event && !known.surfaces.includes(surface)) return known;
    const press: Press = { event, surfaces: [], lost: new Set(), framed: false, closed: false };
    this.presses.set(pointer, press);
    return press;
  }
}
