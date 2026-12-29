/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Triple } from '../color/matrix.js';
import type { Said } from '../../locale/phrase.js';
import type { Port } from '../ports.js';

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}
/** In the pixels of the screen, and not in the points that windows are counted in. */
export interface PixelArea extends ScreenPoint {
  readonly width: number;
  readonly height: number;
}
/** What was on the screen. Beyond its edge a pixel has no opacity. */
export interface ScreenPicture {
  readonly width: number;
  readonly height: number;
  /** Red, green, blue and opacity, from 0 to 255. */
  readonly pixels: Uint8ClampedArray;
}

export interface ScreenState {
  /** `ask`: the person has to allow it first. `closed`: there is no way to see the screen here. */
  readonly access: 'open' | 'ask' | 'closed';
  /** The whole screen, in its pixels. */
  readonly width: number;
  readonly height: number;
  /** How many pixels a point has. */
  readonly scale: number;
  /** What the numbers of its pixels stand for. */
  readonly space: 'srgb' | 'p3';
  readonly trouble?: Said;
}

/** The pixels of the screen, as Digital Colour Meter and Magnifier look at them. */
export interface ScreenPort extends Port<ScreenState> {
  /** In its own pixels, or in another size. Null where there is no picture yet. */
  readonly read: (
    area: PixelArea,
    size?: { readonly width: number; readonly height: number },
  ) => Promise<ScreenPicture | null>;
  /** Where the pointer is, in pixels. Left out where only the system knows. */
  readonly pointer?: () => ScreenPoint | null;
  /** Asks the person, once they have pressed something. */
  readonly allow?: () => Promise<void>;
  /** Nobody looks at the screen any more. */
  readonly release: () => void;
  /** Lets the person choose one colour of the screen by the means of the system, in sRGB. */
  readonly pick?: () => Promise<Triple | null>;
}
