/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Map as LibraryMap } from 'maplibre-gl';

export type MapLibrary = typeof import('maplibre-gl');

/** A place to draw a picture on, of a page or of a system. */
export interface DrawingBoard {
  readonly context: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
}
/** Shows what a map has just drawn. */
export interface MapScreen {
  readonly show: () => void;
  readonly end: () => void;
}
/** MapLibre together with what it needs of the place that it runs in. */
export interface MapHost {
  readonly library: MapLibrary;
  /** A box for a map. It is never shown: what is drawn in it goes on to a surface of KGX. */
  readonly box: (size: () => { readonly width: number; readonly height: number }) => HTMLElement;
  readonly board: (width: number, height: number) => DrawingBoard;
  /** Loads an external/data-URL image for custom map pins (cached by host). */
  readonly loadImage?: (src: string) => Promise<CanvasImageSource | null>;
  /** Brings frames of a map to the surface that `CanvasSurface` gave. */
  readonly screen: (map: LibraryMap, surface: unknown) => MapScreen;
  /** @deprecated The ratio is now stable for the lifetime of a gesture. */
  readonly dynamicScale?: boolean;
}

let open: (() => Promise<MapHost>) | undefined;
let opened: Promise<MapHost> | undefined;

/** Tells how MapLibre is loaded here. It is large, so nothing of it is read before the first map. */
export function provideMapHost(load: () => Promise<MapHost>): void {
  open = load;
  opened = undefined;
}

export function mapHost(): Promise<MapHost> {
  if (!open) return Promise.reject(new Error('No maps here: call provideMapHost first.'));
  opened ??= open();
  // A failed download is tried again with the next map.
  opened.catch(() => (opened = undefined));
  return opened;
}
