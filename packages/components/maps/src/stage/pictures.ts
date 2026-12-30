/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Map as LibraryMap, StyleImageMetadata } from 'maplibre-gl';
import type { DrawingBoard, MapHost } from '../library.js';
import { kindOf } from '../places/kinds.js';
import { drawPlaceSign, PLACE_SIGN } from '../places/sign.js';

/** Draws a picture by its name; `undefined` when that name is not known. */
export type DrawPicture = (name: string, make: MakeBoard) => DrawingBoard | undefined;
/** A board of so many points, on which one point is one step. */
export type MakeBoard = (width: number, height: number) => DrawingBoard;

const SHIELD = { width: 26, height: 16, round: 4.5 } as const;

/** Gives the map each picture that it asks for, drawn as sharp as the screen shows it. */
export class PictureBook {
  readonly #map: LibraryMap;
  readonly #host: MapHost;
  readonly #ratio: () => number;
  readonly #draw: DrawPicture | undefined;
  readonly #names = new Set<string>();

  constructor(map: LibraryMap, host: MapHost, ratio: () => number, draw: DrawPicture | undefined) {
    this.#map = map;
    this.#host = host;
    this.#ratio = ratio;
    this.#draw = draw;
    map.setMissingStyleImageResolver(async (name) => this.#add(name));
  }

  /** The names stay known, and are drawn again as they are asked for. */
  clear(): void {
    for (const name of this.#names) {
      if (!this.#map.hasImage(name)) continue;
      const again = this.#picture(name);
      this.#map.removeImage(name);
      if (again) this.#map.addImage(name, again.image, again.how);
    }
  }

  #add(name: string): void {
    if (this.#map.hasImage(name)) return;
    const made = this.#picture(name);
    if (!made) return;
    this.#names.add(name);
    this.#map.addImage(name, made.image, made.how);
  }

  #picture(
    name: string,
  ): { readonly image: ImageData; readonly how: Partial<StyleImageMetadata> } | undefined {
    const ratio = Math.max(1, this.#ratio());
    const make: MakeBoard = (width, height) => {
      const board = this.#host.board(Math.ceil(width * ratio), Math.ceil(height * ratio));
      board.context.scale(ratio, ratio);
      return board;
    };
    const board = this.#own(name, make) ?? this.#draw?.(name, make);
    if (!board) return undefined;
    const image = board.context.getImageData(0, 0, board.width, board.height);
    if (name !== 'shield') return { image, how: { pixelRatio: ratio } };
    const { width, height, round } = SHIELD;
    const [w, h, r] = [width * ratio, height * ratio, round * ratio];
    return {
      image,
      how: {
        pixelRatio: ratio,
        // Only the middle grows with the number of the road.
        stretchX: [[r, w - r]],
        stretchY: [[r, h - r]],
        content: [r, 0, w - r, h],
      },
    };
  }

  #own(name: string, make: MakeBoard): DrawingBoard | undefined {
    if (name === 'shield') {
      const board = make(SHIELD.width, SHIELD.height);
      const { context } = board;
      context.fillStyle = '#ffffff';
      context.strokeStyle = 'rgba(40, 52, 78, 0.55)';
      context.lineWidth = 1;
      context.beginPath();
      context.roundRect(0.5, 0.5, SHIELD.width - 1, SHIELD.height - 1, SHIELD.round);
      context.fill();
      context.stroke();
      return board;
    }
    if (!name.startsWith('poi:')) return undefined;
    const [, group, detail] = name.split(':');
    const board = make(PLACE_SIGN, PLACE_SIGN);
    drawPlaceSign(board.context, kindOf(detail, group), PLACE_SIGN / 2, PLACE_SIGN / 2);
    return board;
  }
}
