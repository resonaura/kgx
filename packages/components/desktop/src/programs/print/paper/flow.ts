/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Color } from '../../mail/html/css.js';
import type { Align, Frame, Inline, Look, Part, Picture, Run } from '../../mail/html/look.js';
import { paperOf } from '../../mail/html/paper.js';
import type { TextFace } from '../../viewer/markup/shapes.js';
import type { Size } from './arrange.js';
import { Ink, type PaperPicture } from './ink.js';
import { isPlain, widthOn } from './letters.js';

/** Pixels of a window are finer than points of paper. */
const POINT = 0.75;
/** Around the text, as a letter has it. */
const EDGE = 50;
const BLACK: Color = { r: 0, g: 0, b: 0, a: 1 };
const GREY: Color = { r: 120, g: 120, b: 125, a: 1 };
const RULE: Color = { r: 200, g: 200, b: 205, a: 1 };

/** Where things are put next, in a column that goes on over the pages. */
interface Place {
  readonly left: number;
  readonly width: number;
}
interface Piece {
  readonly text: string;
  readonly look: Look;
  readonly width: number;
}
interface Drawn {
  readonly picture: PaperPicture | null;
  readonly alt: string;
  readonly size: Size;
  readonly src: string;
}
type Word = Piece | Drawn;
const isDrawn = (word: Word): word is Drawn => 'picture' in word;

const faceOf = ({ bold, italic, mono, serif }: Look): TextFace => ({
  font: mono ? 'mono' : serif ? 'serif' : 'sans',
  bold,
  italic,
});
/** Light letters were for a dark window; on paper nobody could read them. */
const onPaper = (color: Color | null): Color =>
  color && (color.r * 299 + color.g * 587 + color.b * 114) / 1000 < 215 ? color : BLACK;

/** Words with the space after them. What a printer has no letters for stays apart. */
const wordsOf = (text: string): readonly string[] => text.match(/\s+|[^\s]+\s*/gu) ?? [];

export type LoadPicture = (src: string) => Promise<PaperPicture | null>;

class Flow {
  private y = EDGE;

  constructor(
    private readonly ink: Ink,
    private readonly pictures: ReadonlyMap<string, PaperPicture | null>,
  ) {
    ink.page();
  }

  private get foot(): number {
    return this.ink.sheet.height - EDGE;
  }
  private need(height: number): void {
    if (this.y + height <= this.foot || this.y <= EDGE) return;
    this.ink.page();
    this.y = EDGE;
  }
  private skip(height: number): void {
    // The space between two things is not carried to the next page.
    if (this.y > EDGE) this.y = Math.min(this.foot, this.y + height);
  }

  private word(run: Run, text: string): Piece {
    const { size } = run.look;
    return { text, look: run.look, width: widthOn(text, size * POINT, faceOf(run.look)) };
  }

  /** Breaks a word that is longer than a line, letter by letter. */
  private split(piece: Piece, width: number): readonly Piece[] {
    if (piece.width <= width) return [piece];
    const out: Piece[] = [];
    let text = '';
    const run = (part: string): Piece =>
      this.word({ kind: 'run', text: part, look: piece.look }, part);
    for (const char of piece.text) {
      if (text !== '' && run(text + char).width > width) {
        out.push(run(text));
        text = char;
      } else text += char;
    }
    return text === '' ? out : [...out, run(text)];
  }

  private picture({ src, alt, width, height }: Picture, most: number): Drawn {
    const picture = this.pictures.get(src) ?? null;
    const own = picture ?? { width: 120, height: 60 };
    const wide = (width ?? (height ? (height * own.width) / own.height : own.width)) * POINT;
    const tall = (height ?? (width ? (width * own.height) / own.width : own.height)) * POINT;
    const by = Math.min(1, most / wide, (this.foot - EDGE) / tall);
    return { picture, alt, src, size: { width: wide * by, height: tall * by } };
  }

  private lines(
    inlines: readonly Inline[],
    width: number,
    pre: boolean,
  ): readonly (readonly Word[])[] {
    const lines: Word[][] = [[]];
    let used = 0;
    const next = (): void => {
      lines.push([]);
      used = 0;
    };
    const put = (word: Word): void => {
      const wide = isDrawn(word) ? word.size.width : widthOf(word);
      if (used > 0 && used + wide > width + 0.5) next();
      if (!isDrawn(word) && used === 0 && word.text.trim() === '' && !pre) return;
      lines.at(-1)?.push(word);
      used += isDrawn(word) ? word.size.width : word.width;
    };
    // The space at the end of a line may hang over it.
    const widthOf = (word: Piece): number =>
      word.text.endsWith(' ')
        ? this.word({ kind: 'run', text: '', look: word.look }, word.text.trimEnd()).width
        : word.width;
    for (const inline of inlines) {
      if (inline.kind === 'break') next();
      else if (inline.kind === 'picture') put(this.picture(inline, width));
      else
        for (const run of inline.kind === 'button' ? inline.runs : [inline])
          run.text.split('\n').forEach((line, at) => {
            if (at > 0) next();
            for (const text of wordsOf(line.replaceAll('\t', '    ')))
              this.split(this.word(run, text), width).forEach(put);
          });
    }
    return lines;
  }

  private line(words: readonly Word[], { left, width }: Place, align: Align, by: number): void {
    const letters = words.filter((word) => !isDrawn(word));
    const size = Math.max(
      0,
      ...letters.map((word) => (isDrawn(word) ? 0 : word.look.size * POINT)),
    );
    const tall = Math.max(0, ...words.map((word) => (isDrawn(word) ? word.size.height + 4 : 0)));
    const high = Math.max((size || 14 * POINT) * by, tall);
    this.need(high);
    const all = words.reduce(
      (sum, word) => sum + (isDrawn(word) ? word.size.width : word.width),
      0,
    );
    let x =
      left +
      Math.max(0, align === 'center' ? (width - all) / 2 : align === 'right' ? width - all : 0);
    const foot = this.y + (tall > size ? high - 4 : (high + size * 0.7) / 2);
    // Letters of one look are written as one, so that they can be read and found as they were.
    let run: { readonly at: number; readonly look: Look; text: string; width: number } | null =
      null;
    const flush = (): void => {
      if (run) this.letters(run.text, run.at, foot, run.width, run.look);
      run = null;
    };
    for (const word of words) {
      if (isDrawn(word)) {
        flush();
        const y = foot - word.size.height;
        if (word.picture) this.ink.picture(word.src, word.picture, x, y, word.size);
        else if (word.alt !== '') this.ink.text(word.alt, x, foot, 8, {}, GREY);
        x += word.size.width;
        continue;
      }
      const same = run && run.look === word.look && isPlain(run.text) === isPlain(word.text);
      if (run && same) {
        run.text += word.text;
        run.width += word.width;
      } else {
        flush();
        run = { at: x, look: word.look, text: word.text, width: word.width };
      }
      x += word.width;
    }
    flush();
    this.y += high;
  }

  private letters(text: string, x: number, foot: number, width: number, look: Look): void {
    const size = look.size * POINT;
    const { behind } = look;
    if (behind && behind.a > 0.1)
      this.ink.box(x, foot - size * 0.9, { width, height: size * 1.2 }, behind);
    const color = onPaper(look.color);
    if (text.trim() !== '') this.ink.text(text, x, foot, size, faceOf(look), color);
    const line = { width, height: Math.max(0.5, size * 0.05) };
    if (look.underline || look.link !== null) this.ink.box(x, foot + size * 0.14, line, color);
    if (look.strike) this.ink.box(x, foot - size * 0.3, line, color);
  }

  all(parts: readonly Part[], place: Place): void {
    for (const part of parts) this.part(part, place);
  }

  private part(part: Part, place: Place): void {
    const { left, width } = place;
    switch (part.kind) {
      case 'text': {
        this.skip(part.space[0] * POINT);
        for (const line of this.lines(part.inlines, width, part.pre))
          this.line(line, place, part.align, part.line);
        this.skip(part.space[1] * POINT);
        break;
      }
      case 'rule':
        this.need(14);
        this.ink.box(left, this.y + 7, { width, height: 0.6 }, part.color ?? RULE);
        this.y += 14;
        break;
      case 'box': {
        this.skip(part.space[0] * POINT);
        this.framed(part.frame, part.parts, place);
        this.skip(part.space[1] * POINT);
        break;
      }
      case 'row':
        this.row(part.cells, place);
        break;
      case 'item': {
        this.need(18);
        const { y } = this;
        const page = this.ink.count;
        this.all(part.parts, { left: left + 18, width: width - 18 });
        // The sign belongs to the first line, which can have begun a new page.
        this.sign(part.sign, left + 4, page === this.ink.count ? y : null);
        break;
      }
      case 'quote': {
        const { y } = this;
        const page = this.ink.count;
        this.all(part.parts, { left: left + 14, width: width - 14 });
        const from = page === this.ink.count ? y : EDGE;
        this.ink.box(left + 2, from, { width: 1.5, height: this.y - from }, RULE);
        break;
      }
    }
  }

  private sign(sign: string, x: number, y: number | null): void {
    if (y === null) return;
    this.ink.text(sign, x, y + 14, 10.5, {}, BLACK);
  }

  private framed(frame: Frame, parts: readonly Part[], { left, width }: Place): void {
    const [top, right, bottom, before] = frame.padding.map((one) => one * POINT);
    const own = frame.width;
    const wanted =
      typeof own === 'number'
        ? own * POINT
        : own === null
          ? width
          : (parseFloat(own) / 100) * width;
    const wide = Math.min(width, wanted, frame.most === null ? width : frame.most * POINT);
    this.skip(top ?? 0);
    this.all(parts, {
      left: left + (before ?? 0),
      width: Math.max(40, wide - (before ?? 0) - (right ?? 0)),
    });
    this.skip(bottom ?? 0);
  }

  /** Cells stand beside each other while they fit on one page. */
  private row(cells: Extract<Part, { kind: 'row' }>['cells'], { left, width }: Place): void {
    const fixed = cells.map(({ frame }) =>
      typeof frame.width === 'number'
        ? frame.width * POINT
        : frame.width === null
          ? null
          : (parseFloat(frame.width) / 100) * width,
    );
    const known = fixed.reduce<number>((sum, one) => sum + (one ?? 0), 0);
    const open = fixed.filter((one) => one === null).length;
    const by = known > width ? width / known : 1;
    const rest = open === 0 ? 0 : Math.max(0, width - known * by) / open;
    if (cells.length > 1 && rest < 30 && open > 0) {
      for (const cell of cells) this.framed(cell.frame, cell.parts, { left, width });
      return;
    }
    this.need(40);
    const start = this.y;
    const page = this.ink.count;
    let end = start;
    let x = left;
    cells.forEach(({ frame, parts }, at) => {
      const wide = (fixed[at] ?? rest / by) * by;
      // A cell that went on to the next page ends the row: what follows goes below it.
      if (this.ink.count === page) this.y = start;
      this.framed({ ...frame, width: null, most: null }, parts, { left: x, width: wide });
      end = this.ink.count === page ? Math.max(end, this.y) : this.y;
      x += wide;
    });
    this.y = end;
  }
}

function* sourcesIn(parts: readonly Part[]): Generator<string> {
  for (const part of parts) {
    if (part.kind === 'text') {
      for (const one of part.inlines) if (one.kind === 'picture') yield one.src;
    } else if (part.kind === 'row') for (const cell of part.cells) yield* sourcesIn(cell.parts);
    else if (part.kind !== 'rule') yield* sourcesIn(part.parts);
  }
}

/** A note, a letter or any other text with pictures, on as many pages as it needs. */
export async function flowPdf(
  html: string,
  title: string,
  sheet: Size,
  load: LoadPicture,
): Promise<Uint8Array> {
  const { parts } = paperOf(html);
  // Pictures that lie elsewhere stay there: loading one tells its owner that the letter was read.
  const near = [...new Set(sourcesIn(parts))].filter((src) => /^(data|blob):/.test(src));
  const pictures = new Map(
    await Promise.all(near.map(async (src) => [src, await load(src).catch(() => null)] as const)),
  );
  const ink = new Ink(sheet);
  new Flow(ink, pictures).all(parts, { left: EDGE, width: sheet.width - 2 * EDGE });
  return ink.finish(title);
}
