/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ScreenPicture } from '../screen/port.js';

/** Where something lies in the picture, in its pixels. */
export interface Place {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface TextLine {
  readonly text: string;
  readonly place: Place;
}

/** Finds what is written in a picture. It stays on the computer. */
export interface TextPort {
  /** Its lines, from the top down. None when nothing is written there. */
  readonly read: (picture: ScreenPicture, signal?: AbortSignal) => Promise<readonly TextLine[]>;
}
