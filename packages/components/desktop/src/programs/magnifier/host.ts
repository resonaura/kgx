/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { OpticPort } from '../../core/optics/port.js';
import type { TextPort } from '../../core/reading/port.js';
import type { SpeechPort } from '../../core/speech/port.js';

/** Where the pictures that the person takes are kept, as files that any program opens. */
export interface ShotFiles {
  /** Gives the path that it has got. */
  readonly write: (name: string, bytes: Uint8Array) => Promise<string>;
  /** Null when the file has gone. */
  readonly read: (path: string) => Promise<Uint8Array | null>;
  /** Opens it where it can be written on. */
  readonly open: (path: string) => void;
}

export interface MagnifierHost {
  readonly optics: OpticPort;
  readonly files: ShotFiles;
  readonly text: TextPort;
  /** Left out where nothing speaks. */
  readonly speech?: SpeechPort;
  readonly copy: (text: string) => void;
  /** As `en-CA`. */
  readonly language: () => string;
  readonly now: () => number;
}
