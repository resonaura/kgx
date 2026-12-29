/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { deflateZlib } from '../../media/png.js';
import { decodeStream } from '../../viewer/pdf/file.js';
import {
  getField,
  isDict,
  isName,
  isRef,
  isStream,
  type PdfDict,
  type PdfName,
  type PdfRef,
  type PdfStream,
  type PdfValue,
} from '../../viewer/pdf/objects.js';
import { ascii, packPdf } from '../../viewer/pdf/say.js';
import { encodePdfText } from '../../viewer/pdf/text.js';
import {
  effectivePageSize,
  type PdfDocumentModel,
  type PdfPageModel,
} from '../../viewer/pdf/types.js';
import type { Sheet } from './arrange.js';

export const name = (value: string): PdfName => ({ kind: 'name', name: value });
export const dict = (entries: Readonly<Record<string, PdfValue>>): PdfDict => ({
  kind: 'dict',
  entries,
});
export const ref = (to: number): PdfRef => ({ kind: 'ref', ref: to, gen: 0 });
/** The length of a number in a file: finer than any printer. */
export const said = (value: number): string =>
  Number.isFinite(value) ? String(Number(value.toFixed(4))) : '0';

type Matrix = readonly [number, number, number, number, number, number];
const cm = (matrix: Matrix): string => `${matrix.map(said).join(' ')} cm`;
/** Marks that are only for the window: they are not on paper. */
const HIDDEN = 2 | 32;

const numbers = (value: PdfValue | undefined): readonly number[] =>
  Array.isArray(value) ? value.map((one) => (typeof one === 'number' ? one : 0)) : [];

/** All that can be reached, so that a document of one page does not bring a whole book. */
function reached(objects: ReadonlyMap<number, PdfValue>, from: readonly number[]) {
  const kept = new Map<number, PdfValue>();
  const waiting = [...from];
  const walk = (value: PdfValue | undefined): void => {
    if (isRef(value)) waiting.push(value.ref);
    else if (isDict(value)) Object.values(value.entries).forEach(walk);
    else if (isStream(value)) Object.values(value.dict.entries).forEach(walk);
    else if (Array.isArray(value)) value.forEach(walk);
  };
  for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
    const value = objects.get(id);
    if (value === undefined || kept.has(id)) continue;
    kept.set(id, value);
    walk(value);
  }
  return kept;
}

/** The page of a file as one drawing that can be put anywhere, with what is written into forms. */
class Forms {
  readonly objects: Map<number, PdfValue>;
  private next: number;
  private readonly made = new Map<number, Promise<PdfRef>>();

  constructor(private readonly pages: readonly PdfPageModel[]) {
    const file = pages.find(({ source }) => source)?.source?.file;
    this.objects = new Map(file?.objects);
    this.next = Math.max(0, ...this.objects.keys()) + 1;
  }

  add(value: PdfValue): PdfRef {
    this.objects.set(this.next, value);
    this.next += 1;
    return ref(this.next - 1);
  }
  stream(entries: Readonly<Record<string, PdfValue>>, text: string): PdfRef {
    const packed = { ...entries, Filter: name('FlateDecode') };
    return this.add({ kind: 'stream', dict: dict(packed), bytes: deflateZlib(ascii(text)) });
  }
  private deref(value: PdfValue | undefined): PdfValue | undefined {
    let now = value;
    for (let step = 0; isRef(now) && step < 16; step += 1) now = this.objects.get(now.ref);
    return now;
  }

  of(at: number): Promise<PdfRef> {
    const known = this.made.get(at);
    if (known) return known;
    const page = this.pages[at];
    if (!page) return Promise.reject(new Error('This page is not there.'));
    const next = this.make(page);
    this.made.set(at, next);
    return next;
  }

  private async make(page: PdfPageModel): Promise<PdfRef> {
    const { source, origin = { x: 0, y: 0 }, width, height } = page;
    const had = source && this.deref(getField(source.dict, 'Contents'));
    const parts = Array.isArray(had) ? had : had === undefined ? [] : [had];
    const streams = parts.map((part) => this.deref(part)).filter(isStream);
    const texts = await Promise.all(streams.map((one) => decodeStream(one)));
    const entries = {
      Type: name('XObject'),
      Subtype: name('Form'),
      BBox: [origin.x, origin.y, origin.x + width, origin.y + height],
    };
    const own = source ? this.deref(getField(source.dict, 'Resources')) : undefined;
    const resources: Record<string, PdfValue> = isDict(own) ? { ...own.entries } : {};
    // The bytes of the parts are joined as they are: letters in them have codes of their own.
    const size = texts.reduce((sum, one) => sum + one.length + 1, 0);
    const bytes = new Uint8Array(size);
    let to = 0;
    for (const one of texts) {
      bytes.set(one, to);
      bytes[to + one.length] = 10;
      to += one.length + 1;
    }
    const drawn: PdfStream = {
      kind: 'stream',
      dict: dict({ ...entries, Resources: dict(resources), Filter: name('FlateDecode') }),
      bytes: deflateZlib(bytes),
    };
    const base = this.add(drawn);
    const marks = this.marks(page);
    if (marks.length === 0) return base;
    const inside: Record<string, PdfValue> = { P: base };
    const lines = ['/P Do'];
    marks.forEach(({ form, matrix }, at) => {
      inside[`A${at}`] = form;
      lines.push(`q ${cm(matrix)} /A${at} Do Q`);
    });
    return this.stream(
      { ...entries, Resources: dict({ XObject: dict(inside) }) },
      lines.join('\n'),
    );
  }

  /** Fields and remarks have looks of their own beside the page, which are put into their places. */
  private marks({ source }: PdfPageModel): readonly { form: PdfRef; matrix: Matrix }[] {
    const all = source && this.deref(getField(source.dict, 'Annots'));
    if (!Array.isArray(all)) return [];
    return all.flatMap((one: PdfValue) => {
      const mark = this.deref(one);
      if (!isDict(mark)) return [];
      const flags = this.deref(getField(mark, 'F'));
      const kind = this.deref(getField(mark, 'Subtype'));
      if (
        (typeof flags === 'number' && (flags & HIDDEN) !== 0) ||
        (isName(kind) && kind.name === 'Popup')
      )
        return [];
      const looks = this.deref(getField(mark, 'AP'));
      let look = isDict(looks) ? getField(looks, 'N') : undefined;
      const states = this.deref(look);
      if (isDict(states)) {
        const state = this.deref(getField(mark, 'AS'));
        look = isName(state) ? states.entries[state.name] : undefined;
      }
      const form = this.deref(look);
      if (!isRef(look) || !isStream(form)) return [];
      const box = numbers(this.deref(form.dict.entries['BBox']));
      const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = numbers(
        this.deref(form.dict.entries['Matrix']),
      );
      const rect = numbers(this.deref(getField(mark, 'Rect')));
      const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = box;
      const corners = [
        [x1, y1],
        [x2, y1],
        [x1, y2],
        [x2, y2],
      ].map(([x = 0, y = 0]) => [a * x + c * y + e, b * x + d * y + f]);
      const xs = corners.map(([x = 0]) => x);
      const ys = corners.map(([, y = 0]) => y);
      const [left, bottom] = [Math.min(...xs), Math.min(...ys)];
      const [wide, high] = [Math.max(...xs) - left, Math.max(...ys) - bottom];
      if (wide <= 0 || high <= 0) return [];
      const [r1 = 0, s1 = 0, r2 = 0, s2 = 0] = rect;
      const sx = Math.abs(r2 - r1) / wide;
      const sy = Math.abs(s2 - s1) / high;
      const matrix: Matrix = [
        sx,
        0,
        0,
        sy,
        Math.min(r1, r2) - left * sx,
        Math.min(s1, s2) - bottom * sy,
      ];
      return [{ form: look, matrix }];
    });
  }
}

/** A page that is turned in its file, upright with its lower left corner in the middle of things. */
function upright(page: PdfPageModel): Matrix {
  const { width, height, rotation, origin = { x: 0, y: 0 } } = page;
  const { x, y } = origin;
  if (rotation === 90) return [0, -1, 1, 0, -y, x + width];
  if (rotation === 180) return [-1, 0, 0, -1, x + width, y + height];
  if (rotation === 270) return [0, 1, -1, 0, y + height, -x];
  return [1, 0, 0, 1, -x, -y];
}

/**
 * A new document whose pages are the sheets. For a printer each sheet is as it lies in it, higher
 * than wide; for reading a lying one stays so.
 */
export async function impose(
  { title, pages }: PdfDocumentModel,
  sheets: readonly Sheet[],
  { forPrinter = false }: { readonly forPrinter?: boolean } = {},
): Promise<Uint8Array> {
  if (pages.some(({ source }) => source?.file.encrypted))
    throw new Error('This PDF is protected and cannot be printed from here.');
  const forms = new Forms(pages);
  const tree = forms.add(null);
  const kids: PdfRef[] = [];
  for (const sheet of sheets) {
    const used: Record<string, PdfValue> = {};
    const turned = forPrinter && sheet.width > sheet.height;
    const lines = turned ? [cm([0, 1, -1, 0, sheet.height, 0])] : [];
    for (const { page: at, x, y, scale } of sheet.pages) {
      const page = pages[at];
      if (!page) continue;
      used[`P${at}`] = await forms.of(at);
      const size = effectivePageSize(page);
      lines.push(
        `q ${cm([scale, 0, 0, scale, x, y])} 0 0 ${said(size.width)} ${said(size.height)} re W n ${cm(upright(page))} /P${at} Do Q`,
      );
    }
    const wide = turned ? sheet.height : sheet.width;
    const high = turned ? sheet.width : sheet.height;
    kids.push(
      forms.add(
        dict({
          Type: name('Page'),
          Parent: tree,
          MediaBox: [0, 0, wide, high],
          Resources: dict({ XObject: dict(used) }),
          Contents: forms.stream({}, lines.join('\n')),
        }),
      ),
    );
  }
  forms.objects.set(tree.ref, dict({ Type: name('Pages'), Kids: kids, Count: kids.length }));
  const root = forms.add(dict({ Type: name('Catalog'), Pages: tree }));
  const info = forms.add(dict({ Title: encodePdfText(title), Producer: 'YuzuOS' }));
  const kept = reached(forms.objects, [root.ref, info.ref]);
  return packPdf(kept, dict({ Root: root, Info: info }));
}
