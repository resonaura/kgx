/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Attachment } from '../../notes/library/types.js';
import type { Block } from '../../notes/text/types.js';

export const PAPERS = ['yellow', 'blue', 'green', 'pink', 'purple', 'gray'] as const;
export type Paper = (typeof PAPERS)[number];

/** What a new note is like. */
export interface Manner {
  readonly paper: Paper;
  /** It stays in front of other windows. */
  readonly above: boolean;
  /** What is behind it shines through. */
  readonly clear: boolean;
  /** The size of the whole note, also while only its title is there. */
  readonly width: number;
  readonly height: number;
}

export interface Sticky extends Manner {
  readonly id: string;
  readonly blocks: readonly Block[];
  readonly created: number;
  readonly edited: number;
  /** Only its title is there. */
  readonly rolled: boolean;
}

export interface StickiesLibrary {
  readonly stickies: readonly Sticky[];
  readonly files: Readonly<Record<string, Attachment>>;
  readonly manner: Manner;
}

export const MANNER: Manner = {
  paper: 'yellow',
  above: false,
  clear: false,
  width: 260,
  height: 220,
};
export const NO_STICKIES: StickiesLibrary = { stickies: [], files: {}, manner: MANNER };

/** The strip with the title; all that is left of a note that is rolled up. */
export const STRIP = 24;
export const LEAST = { width: 140, height: 80 } as const;
export const MOST = { width: 1600, height: 1400 } as const;
