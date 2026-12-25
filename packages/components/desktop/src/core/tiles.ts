/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from './value.js';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Tells the program under a point of the page; `null` says that nothing is in the hand any more. */
export type TileAt = (at: Point | null) => string | null;

/** The icons that files can be let go on. Those who draw icons say where they are. */
export class DropTiles {
  private readonly marked = createValue<string | null>(null);
  private readonly places = new Set<TileAt>();

  /** The program whose icon takes what is in the hand now. */
  readonly state = this.marked.state;
  readonly subscribe = this.marked.subscribe;

  /** Adds a place with icons; the answer takes it away again. */
  readonly add = (find: TileAt): (() => void) => {
    this.places.add(find);
    return () => void this.places.delete(find);
  };

  /** The program under this point of the page, where `takes` agrees. It gets the mark. */
  over(at: Point | null, takes: (app: string) => boolean): string | null {
    let app: string | null = null;
    // Each one is asked: a dock that hides has to know that the hand has gone.
    for (const find of this.places) app = find(at) ?? app;
    const next = app !== null && takes(app) ? app : null;
    this.marked.set(() => next);
    return next;
  }
}
