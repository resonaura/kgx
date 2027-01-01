/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import type { Phrase } from '../../locale/phrase.js';
import type { MediaBridge } from '../media/types.js';
import { deduplicatePhotos, type AppleAccount, type DeduplicationStats } from '../sync/index.js';
import type { PhotoEditState } from '../viewer/types.js';
import { NO_ACCOUNTS, type AccountsState } from './accounts.js';
import type { PhotoCachePort, PhotoCacheStats } from './cache.js';
import type { Album, Collection, LibraryPhoto } from './library/types.js';

export interface PhotosViewState extends AccountsState {
  readonly collection: Collection;
  readonly query: string;
  /** How far the library is looked at from. */
  readonly scale: 'years' | 'months' | 'all';
  /** The height of a row of photos. */
  readonly tile: number;
  /** All tiles are squares, or as wide as their photos are. */
  readonly square: boolean;
  readonly chosen: ReadonlySet<string>;
  /** The one that is shown large. */
  readonly openId: string | null;
  readonly info: boolean;
  readonly editing: boolean;
  /** The hidden ones may be seen until the window looks elsewhere. */
  readonly unlocked: boolean;
  readonly accountsOpen: boolean;
  readonly slideshow: readonly string[] | null;
  /** Those that are to be deleted for good, while the person is asked. */
  readonly erasing: readonly string[] | null;
  /** An album whose name or rules are written now. Null of an id is a new one. */
  readonly albumSheet: { readonly id: string | null; readonly smart: boolean } | null;
  readonly photos: readonly LibraryPhoto[];
  readonly albums: readonly Album[];
  readonly folders: readonly string[];
  readonly twins: readonly (readonly LibraryPhoto[])[];
  readonly copied: PhotoEditState | null;
  readonly reading: { readonly done: number; readonly all: number } | null;
  readonly loaded: boolean;
  readonly stats: DeduplicationStats;
  readonly cacheStats: PhotoCacheStats | null;
  readonly notice: Phrase | null;
}

export interface PhotosSessionOptions {
  readonly media?: MediaBridge;
  /** Where the albums stay, and all that was done to photos. */
  readonly store?: StorePort;
  /** Persistent disk cache (thumbnails, originals, encrypted Hidden storage). */
  readonly cache?: PhotoCachePort;
  readonly onOpenInViewer?: (path: string) => void;
  /** Whether the person is who the desktop is locked for. Without it hidden photos open at a press. */
  readonly verify?: (password: string) => Promise<boolean>;
  readonly fetchFn?: typeof fetch;
  /** The Apple Account of the system, whose photos are shown here too. */
  readonly apple?: AppleAccount;
}

export const FIRST_STATE: PhotosViewState = {
  ...NO_ACCOUNTS,
  collection: 'library',
  query: '',
  scale: 'all',
  tile: 132,
  square: true,
  chosen: new Set(),
  openId: null,
  info: false,
  editing: false,
  unlocked: false,
  accountsOpen: false,
  slideshow: null,
  albumSheet: null,
  erasing: null,
  photos: [],
  albums: [],
  folders: [],
  twins: [],
  copied: null,
  reading: null,
  loaded: false,
  stats: deduplicatePhotos([]).stats,
  cacheStats: null,
  notice: null,
};
