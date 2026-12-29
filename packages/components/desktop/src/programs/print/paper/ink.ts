/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { deflateZlib } from '../../media/png.js';
import type { Color } from '../../mail/html/css.js';
import type { TextFace } from '../../viewer/markup/shapes.js';
import type { PdfRef, PdfValue } from '../../viewer/pdf/objects.js';
import { ascii, packPdf } from '../../viewer/pdf/say.js';
import { encodePdfText, pdfString, winAnsi } from '../../viewer/pdf/text.js';
import type { Size } from './arrange.js';
import { dict, name, ref, said } from './impose.js';
import { DOTS, drawLetters, RISE, TALL } from './letters.js';

export interface PaperPicture extends Size {
  /** Four bytes for a pixel. */
  readonly pixels: Uint8Array;
  /** The same as a JPEG, where that is smaller and loses no holes. */
  readonly jpeg?: Uint8Array;
}

const FONTS = {
  sans: ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'],
  serif: ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'],
  mono: ['Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique'],
} as const;
const colorOf = ({ r, g, b }: Color): string => [r, g, b].map((part) => said(part / 255)).join(' ');

/** Pages in the making. Places are from the upper left corner, as they are read. */
export class Ink {
  private readonly objects = new Map<number, PdfValue>();
  private readonly fonts = new Map<string, readonly [key: string, at: PdfRef]>();
  private readonly pictures = new Map<unknown, readonly [key: string, at: PdfRef]>();
  private readonly pages: { size: Size; lines: string[]; used: Map<string, PdfRef> }[] = [];
  private next = 3;

  constructor(readonly sheet: Size) {}

  get count(): number {
    return this.pages.length;
  }
  page(size: Size = this.sheet): void {
    this.pages.push({ size, lines: [], used: new Map() });
  }
  private get now() {
    if (this.pages.length === 0) this.page();
    const last = this.pages.at(-1);
    if (!last) throw new Error('A page was just made.');
    return last;
  }
  private add(value: PdfValue): PdfRef {
    this.objects.set(this.next, value);
    this.next += 1;
    return ref(this.next - 1);
  }
  private write(line: string): void {
    this.now.lines.push(line);
  }

  private font({ font = 'sans', bold, italic }: TextFace): string {
    const base = FONTS[font][(bold ? 1 : 0) + (italic ? 2 : 0)] ?? 'Helvetica';
    const known = this.fonts.get(base);
    if (known) return known[0];
    const at = this.add(
      dict({
        Type: name('Font'),
        Subtype: name('Type1'),
        BaseFont: name(base),
        Encoding: name('WinAnsiEncoding'),
      }),
    );
    const key = `F${this.fonts.size + 1}`;
    this.fonts.set(base, [key, at]);
    return key;
  }

  private image({ width, height, pixels, jpeg }: PaperPicture): PdfRef {
    const sheet = {
      Type: name('XObject'),
      Subtype: name('Image'),
      Width: width,
      Height: height,
      BitsPerComponent: 8,
    };
    const stream = (entries: Record<string, PdfValue>, bytes: Uint8Array): PdfRef =>
      this.add({ kind: 'stream', dict: dict({ ...sheet, ...entries }), bytes });
    if (jpeg) return stream({ ColorSpace: name('DeviceRGB'), Filter: name('DCTDecode') }, jpeg);
    const count = width * height;
    const colors = new Uint8Array(count * 3);
    const alpha = new Uint8Array(count);
    let holes = false;
    for (let at = 0; at < count; at += 1) {
      const whole = pixels[at * 4 + 3] ?? 255;
      alpha[at] = whole;
      holes ||= whole < 255;
      // Where nothing is seen nothing has to be said.
      if (whole > 0) colors.set(pixels.subarray(at * 4, at * 4 + 3), at * 3);
    }
    const Filter = name('FlateDecode');
    const mask: Record<string, PdfValue> = holes
      ? { SMask: stream({ ColorSpace: name('DeviceGray'), Filter }, deflateZlib(alpha)) }
      : {};
    return stream({ ColorSpace: name('DeviceRGB'), Filter, ...mask }, deflateZlib(colors));
  }

  picture(key: unknown, picture: PaperPicture, x: number, y: number, size: Size): void {
    const known = this.pictures.get(key) ?? [`P${this.pictures.size + 1}`, this.image(picture)];
    this.pictures.set(key, known);
    this.now.used.set(known[0], known[1]);
    const bottom = this.now.size.height - y - size.height;
    this.write(
      `q ${said(size.width)} 0 0 ${said(size.height)} ${said(x)} ${said(bottom)} cm /${known[0]} Do Q`,
    );
  }

  /** Letters whose foot is at `y`. */
  text(text: string, x: number, y: number, size: number, face: TextFace, color: Color): void {
    const plain = winAnsi(text);
    if (plain !== null) {
      this.write(
        `BT ${colorOf(color)} rg /${this.font(face)} ${said(size)} Tf ${said(x)} ${said(this.now.size.height - y)} Td ${pdfString(plain)} Tj ET`,
      );
      return;
    }
    const css = `rgb(${color.r}, ${color.g}, ${color.b})`;
    const drawn = drawLetters(text, size, face, css);
    if (!drawn) {
      this.text(
        [...text].map((char) => (winAnsi(char) ? char : '?')).join(''),
        x,
        y,
        size,
        face,
        color,
      );
      return;
    }
    const key = JSON.stringify([text, size, face, css]);
    this.picture(key, drawn, x, y - size * RISE, {
      width: drawn.width / DOTS,
      height: size * TALL,
    });
  }

  box(x: number, y: number, { width, height }: Size, color: Color): void {
    this.write(
      `${colorOf(color)} rg ${said(x)} ${said(this.now.size.height - y - height)} ${said(width)} ${said(height)} re f`,
    );
  }

  finish(title: string): Uint8Array {
    if (this.pages.length === 0) this.page();
    const fonts = dict(Object.fromEntries(this.fonts.values()));
    const kids = this.pages.map(({ size, lines, used }) => {
      const contents = this.add({
        kind: 'stream',
        dict: dict({ Filter: name('FlateDecode') }),
        bytes: deflateZlib(ascii(lines.join('\n'))),
      });
      return this.add(
        dict({
          Type: name('Page'),
          Parent: ref(2),
          MediaBox: [0, 0, size.width, size.height],
          Resources: dict({ Font: fonts, XObject: dict(Object.fromEntries(used)) }),
          Contents: contents,
        }),
      );
    });
    this.objects.set(1, dict({ Type: name('Catalog'), Pages: ref(2) }));
    this.objects.set(2, dict({ Type: name('Pages'), Kids: kids, Count: kids.length }));
    const info = this.add(dict({ Title: encodePdfText(title), Producer: 'YuzuOS' }));
    return packPdf(this.objects, dict({ Root: ref(1), Info: info }));
  }
}
