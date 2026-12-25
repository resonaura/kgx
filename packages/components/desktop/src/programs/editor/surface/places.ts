/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Spot } from '../model/types.js';
import type { Piece, Word } from './words.js';

export interface RectBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface Measured {
  getBoundingClientRect(): RectBox;
}

const isMeasured = (value: unknown): value is Measured =>
  typeof value === 'object' &&
  value !== null &&
  'getBoundingClientRect' in value &&
  typeof value.getBoundingClientRect === 'function';

export const boxOf = (value: unknown): RectBox | null =>
  isMeasured(value) ? value.getBoundingClientRect() : null;

export interface Probe {
  readonly key: string;
  readonly look: number;
  readonly pieces: readonly Piece[];
}

const probeOf = (look: number, pieces: readonly Piece[]): Probe => ({
  key: `${look}|${JSON.stringify(pieces.map((p) => [p.display ?? p.text, p.marks.bold, p.marks.size, p.marks.font]))}`,
  look,
  pieces,
});

interface Placed {
  readonly word: Word;
  readonly node: unknown;
}

interface LineLayout {
  readonly look: number;
  readonly node: unknown;
  readonly words: Map<number, Placed>;
}

const away = (value: number, from: number, to: number): number =>
  value < from ? from - value : value > to ? value - to : 0;

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

/** Maps pointer coordinates and vertical cursor navigation onto renderer-neutral word boxes. */
export class Places {
  private readonly lines = new Map<string, LineLayout>();
  private readonly widths = new Map<string, readonly number[]>();

  block(id: string, node: unknown, look = 0): void {
    if (node === null) this.lines.delete(id);
    else this.lines.set(id, { look, node, words: this.lines.get(id)?.words ?? new Map() });
  }

  word(id: string, index: number, placed: Placed | null): void {
    const line = this.lines.get(id) ?? { look: 0, node: null, words: new Map() };
    if (!this.lines.has(id)) this.lines.set(id, line);
    if (placed) line.words.set(index, placed);
    else line.words.delete(index);
  }

  learn(key: string, widths: readonly number[]): void {
    if (this.widths.size > 4000) this.widths.clear();
    this.widths.set(key, widths);
  }

  boxOfBlock(id: string): RectBox | null {
    return boxOf(this.lines.get(id)?.node);
  }

  private rows(id: string): readonly (Placed & { readonly box: RectBox })[] {
    const words = [...(this.lines.get(id)?.words ?? [])].sort(([a], [b]) => a - b);
    return words.flatMap(([, placed]) => {
      const box = boxOf(placed.node);
      return box ? [{ ...placed, box }] : [];
    });
  }

  private row(id: string, y: number): readonly (Placed & { readonly box: RectBox })[] {
    const all = this.rows(id);
    const far = (box: RectBox): number => away(y, box.y, box.y + box.height);
    const [nearest] = all.toSorted((a, b) => far(a.box) - far(b.box));
    if (!nearest) return [];
    const middle = nearest.box.y + nearest.box.height / 2;
    return all.filter(({ box }) => away(middle, box.y, box.y + box.height) === 0);
  }

  at(ids: readonly string[], x: number, y: number): { spot: Spot; probe?: Probe } | null {
    let id: string | undefined;
    let least = Infinity;
    for (const entry of ids) {
      const box = this.boxOfBlock(entry);
      const far = box ? away(y, box.y, box.y + box.height) : Infinity;
      if (far >= least) continue;
      [id, least] = [entry, far];
      if (far === 0) break;
    }
    const line = id === undefined ? undefined : this.lines.get(id);
    if (id === undefined || !line) return null;
    const row = this.row(id, y);
    const [first] = row;
    const last = row.at(-1);
    if (!first || !last) return { spot: { block: id, at: 0 } };
    const inside = row.find(({ box }) => x >= box.x && x < box.x + box.width);
    if (!inside) {
      const before = Math.abs(x - first.box.x) < Math.abs(x - (last.box.x + last.box.width));
      return { spot: { block: id, at: before ? first.word.from : this.endOf(id, last) } };
    }
    const { word, box } = inside;
    const text = word.pieces.map((piece) => piece.text).join('');
    const probe = probeOf(line.look, word.pieces);
    const known = this.widths.get(probe.key);
    const widths =
      known ?? Array.from({ length: text.length + 1 }, (_, at) => at / Math.max(1, text.length));
    const full = widths.at(-1) || 1;
    const fromLeft = box.width > 0 ? ((x - box.x) / box.width) * full : 0;
    const goal = RTL.test(text) ? full - fromLeft : fromLeft;
    let at = 0;
    while (at < text.length && (Number(widths[at]) + Number(widths[at + 1])) / 2 < goal) at += 1;
    const after = text.codePointAt(Math.max(0, at - 1)) ?? 0;
    if (at > 0 && after > 0xffff) at += 1;
    const spot = this.within(id, last, { block: id, at: word.from + at });
    return { spot, ...(known || text.length < 2 ? {} : { probe }) };
  }

  private endOf(id: string, { word }: Placed): number {
    const more = this.rows(id).at(-1)?.word.to !== word.to;
    const text = word.pieces.map((piece) => piece.text).join('');
    return more && /\s$/.test(text) ? word.to - 1 : word.to;
  }

  private within(id: string, last: Placed, spot: Spot): Spot {
    return spot.at === last.word.to ? { ...spot, at: this.endOf(id, last) } : spot;
  }

  edges(id: string, y: number): readonly [number, number] | null {
    const row = this.row(id, y);
    const [first] = row;
    const last = row.at(-1);
    return first && last ? [first.word.from, this.endOf(id, last)] : null;
  }

  beside(ids: readonly string[], from: Spot, caret: RectBox, x: number, by: -1 | 1): Spot | null {
    const middle = caret.y + caret.height / 2;
    const here = this.edges(from.block, middle);
    for (const step of [0.9, 1.4, 2, 3, 5]) {
      const y = middle + by * step * caret.height;
      const spot = this.at(ids, x, y)?.spot;
      if (!spot) return null;
      if (spot.block !== from.block) return spot;
      const there = this.edges(spot.block, y);
      if (here && there && there[0] !== here[0]) return spot;
    }
    return null;
  }
}
