/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Shot } from '../../media/shot.js';
import type { UnifiedPhoto } from '../../sync/index.js';
import type { PhotoEditState } from '../../viewer/types.js';

/** What was read out of a file once, and is kept so that it is not read again. */
export interface PhotoFacts {
  /** Of the file that it was read from: another file has facts of its own. */
  readonly stamp: string;
  readonly width?: number;
  readonly height?: number;
  readonly shot?: Shot;
  readonly keywords?: readonly string[];
  /** How the picture looks, in 64 bits. */
  readonly look?: string;
}

/** What the person did to one photo. Its file stays as it is. */
export interface PhotoNote {
  readonly favorite?: boolean;
  readonly title?: string;
  readonly caption?: string;
  readonly keywords?: readonly string[];
  readonly people?: readonly string[];
  /** Another time than the one the camera wrote. */
  readonly takenAt?: number;
  readonly hidden?: boolean;
  /** When it was put among the deleted ones. */
  readonly deletedAt?: number;
  /** When the library saw it for the first time. */
  readonly addedAt?: number;
  readonly edit?: PhotoEditState;
  /** Taken out of the library for good, while a server may still have it. */
  readonly gone?: boolean;
}

/** What is to be written down. A field that is `undefined` is taken away. */
export type NotePatch = { readonly [Key in keyof PhotoNote]?: PhotoNote[Key] | undefined };

export type RuleField =
  | 'title'
  | 'keyword'
  | 'person'
  | 'camera'
  | 'lens'
  | 'date'
  | 'kind'
  | 'favorite'
  | 'edited'
  | 'iso'
  | 'place';
export type RuleTest = 'is' | 'is-not' | 'contains' | 'before' | 'after' | 'over' | 'under';
export interface AlbumRule {
  readonly field: RuleField;
  readonly test: RuleTest;
  readonly value: string;
}

export interface Album {
  readonly id: string;
  readonly name: string;
  /** In the order that they were put in. A smart album has none of its own. */
  readonly photos: readonly string[];
  readonly rules?: { readonly all: boolean; readonly of: readonly AlbumRule[] };
}

export const KINDS = [
  'video',
  'selfie',
  'live',
  'portrait',
  'panorama',
  'screenshot',
  'recording',
] as const;
export type PhotoKind = (typeof KINDS)[number];

/** A photo with all that is known of it. */
export interface LibraryPhoto extends UnifiedPhoto {
  readonly title: string;
  readonly caption: string;
  readonly keywords: readonly string[];
  readonly people: readonly string[];
  readonly shot: Shot | null;
  readonly kinds: ReadonlySet<PhotoKind>;
  readonly look: string | null;
  readonly hidden: boolean;
  readonly deletedAt: number | null;
  readonly addedAt: number;
  readonly edit: PhotoEditState | null;
}

export type Collection =
  | 'library'
  | 'days'
  | 'memories'
  | 'trips'
  | 'people'
  | 'featured'
  | 'favorites'
  | 'imports'
  | 'duplicates'
  | 'hidden'
  | 'deleted'
  | 'map'
  | `kind:${PhotoKind}`
  | `album:${string}`
  | `folder:${string}`
  | `person:${string}`
  | `memory:${string}`
  | `source:${'local' | 'immich' | 'icloud'}`;
