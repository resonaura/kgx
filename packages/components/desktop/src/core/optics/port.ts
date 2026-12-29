/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Said } from '../../locale/phrase.js';
import type { Port } from '../ports.js';
import type { PixelArea, ScreenPicture, ScreenPoint } from '../screen/port.js';

export type OpticKind = 'camera' | 'desk' | 'screen';
/** Something that a lens can look through. */
export interface OpticSource {
  readonly id: string;
  readonly kind: OpticKind;
  /** The name that a camera has of its own. Left out where none is known. */
  readonly name?: string;
}
export interface OpticState {
  readonly sources: readonly OpticSource[];
  /** The one that is open. */
  readonly open: string | null;
  /** `ask`: the person has to press something before it may be seen. */
  readonly phase: 'shut' | 'ask' | 'opening' | 'live';
  readonly width: number;
  readonly height: number;
  /** Whether its lamp is on. Null where it has none. */
  readonly lamp: boolean | null;
  readonly trouble?: Said;
}

/** Cameras and the screen, as Magnifier looks through them. */
export interface OpticPort extends Port<OpticState> {
  /** `asked`: the person has just pressed something for it. */
  readonly open: (id: string, asked: boolean) => Promise<void>;
  readonly close: () => void;
  /** A part of what is there now, in this size. Null until there is something. */
  readonly look: (area: PixelArea, width: number, height: number) => Promise<ScreenPicture | null>;
  readonly light: (on: boolean) => Promise<void>;
  /** Where the pointer is in what is seen; only of the screen. */
  readonly pointer?: () => ScreenPoint | null;
}
