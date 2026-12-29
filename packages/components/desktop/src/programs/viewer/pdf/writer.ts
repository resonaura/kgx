/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { bakeMarkup, type PdfInk, MULTIPLY } from './bake.js';
import { commentsOf, hasComments } from './comments.js';
import {
  getField,
  isDict,
  isName,
  isRef,
  isStream,
  type PdfDict,
  type PdfName,
  type PdfRef,
  type PdfValue,
} from './objects.js';
import { ascii, sayValue } from './say.js';
import { encodePdfText } from './text.js';
import type { PdfDocumentModel, PdfFile, PdfPageModel } from './types.js';

const FONTS = [
  ['F1', 'Helvetica'],
  ['F2', 'Helvetica-Bold'],
  ['F3', 'Courier'],
  ['F4', 'Times-Roman'],
  ['F5', 'Helvetica-Oblique'],
  ['F6', 'Helvetica-BoldOblique'],
  ['F7', 'Courier-Bold'],
  ['F8', 'Courier-Oblique'],
  ['F9', 'Courier-BoldOblique'],
  ['F10', 'Times-Bold'],
  ['F11', 'Times-Italic'],
  ['F12', 'Times-BoldItalic'],
] as const;
const ALPHAS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;

const name = (value: string): PdfName => ({ kind: 'name', name: value });
const dict = (entries: Readonly<Record<string, PdfValue>>): PdfDict => ({ kind: 'dict', entries });
/** Creates an empty letter-size page ready for notes, sketching, or insertion into a PDF. */
export function createBlankPdfPage(id: string, width = 612, height = 792): PdfPageModel {
  return { id, width, height, rotation: 0, stream: '', markup: [] };
}

/** Runs of equal bytes said once: enough for lines of text on nothing. */
function runLengths(bytes: Uint8Array): Uint8Array {
  const out: number[] = [];
  let at = 0;
  while (at < bytes.length) {
    let run = 1;
    while (run < 128 && at + run < bytes.length && bytes[at + run] === bytes[at]) run += 1;
    if (run > 1) {
      out.push(257 - run, bytes[at] ?? 0);
      at += run;
      continue;
    }
    const start = at;
    while (at < bytes.length && at - start < 128 && bytes[at + 1] !== bytes[at]) at += 1;
    out.push(at - start - 1, ...bytes.subarray(start, at));
  }
  out.push(128);
  return Uint8Array.from(out);
}

/** A file in the making: numbered objects, and copies of those that come from opened files. */
class Output {
  private readonly chunks: Uint8Array[] = [];
  private readonly offsets: number[] = [0];
  private size = 0;
  private readonly copies = new Map<PdfFile, Map<number, number>>();
  private readonly waiting: {
    readonly file: PdfFile;
    readonly from: number;
    readonly to: number;
  }[] = [];

  constructor() {
    // The bytes above 127 tell a mailer or a copier that this is not text.
    this.push(ascii('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n'));
  }

  private push(bytes: Uint8Array): void {
    this.chunks.push(bytes);
    this.size += bytes.length;
  }

  reserve(): PdfRef {
    this.offsets.push(0);
    return { kind: 'ref', ref: this.offsets.length - 1, gen: 0 };
  }

  /** Says what an object of an opened file has become here; 0 when it is gone. */
  place(file: PdfFile, from: number, to: number): void {
    const known = this.copies.get(file) ?? new Map<number, number>();
    known.set(from, to);
    this.copies.set(file, known);
  }

  private numberOf(file: PdfFile, from: number): number {
    const known = this.copies.get(file)?.get(from);
    if (known !== undefined) return known;
    if (!file.objects.has(from)) return 0;
    const to = this.reserve().ref;
    this.place(file, from, to);
    this.waiting.push({ file, from, to });
    return to;
  }

  private text(value: PdfValue | undefined, file: PdfFile | null): string {
    return sayValue(value, (ref) => (file ? this.numberOf(file, ref) : ref));
  }

  /** References inside the value are to `file`, or to objects of this output without one. */
  write(at: PdfRef, value: PdfValue | undefined, file: PdfFile | null = null): void {
    if (isStream(value)) {
      const { Length: _length, ...entries } = value.dict.entries;
      this.writeStream(at, this.text(dict(entries), file).slice(3, -3), value.bytes);
      return;
    }
    // Said first: naming the parts may reserve numbers, but must not write between them.
    const body = this.text(value, file);
    this.offsets[at.ref] = this.size;
    this.push(ascii(`${at.ref} 0 obj\n${body}\nendobj\n`));
  }

  writeStream(at: PdfRef, entries: string, bytes: Uint8Array): void {
    this.offsets[at.ref] = this.size;
    this.push(ascii(`${at.ref} 0 obj\n<< ${entries} /Length ${bytes.length} >>\nstream\n`));
    this.push(bytes);
    this.push(ascii('\nendstream\nendobj\n'));
  }

  /** An object of this output that holds a value of an opened file. */
  adopt(value: PdfValue | undefined, file: PdfFile): PdfRef {
    if (isRef(value)) {
      const to = this.numberOf(file, value.ref);
      if (to > 0) return { kind: 'ref', ref: to, gen: 0 };
    }
    const at = this.reserve();
    this.write(at, value, file);
    return at;
  }

  finish(root: PdfRef, info: PdfRef): Uint8Array {
    for (let next = this.waiting.pop(); next; next = this.waiting.pop())
      this.write(
        { kind: 'ref', ref: next.to, gen: 0 },
        next.file.objects.get(next.from),
        next.file,
      );
    const start = this.size;
    const rows = this.offsets
      .slice(1)
      .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
      .join('');
    this.push(
      ascii(
        `xref\n0 ${this.offsets.length}\n0000000000 65535 f \n${rows}` +
          `trailer\n<< /Size ${this.offsets.length} /Root ${root.ref} 0 R /Info ${info.ref} 0 R >>\n` +
          `startxref\n${start}\n%%EOF\n`,
      ),
    );
    const out = new Uint8Array(this.size);
    let at = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, at);
      at += chunk.length;
    }
    return out;
  }
}

function writeInk(out: Output, ink: PdfInk): PdfRef {
  const mask = out.reserve();
  const sheet = `/Type /XObject /Subtype /Image /BitsPerComponent 8`;
  out.writeStream(
    mask,
    `${sheet} /Width ${ink.width} /Height ${ink.height} /ColorSpace /DeviceGray /Filter /RunLengthDecode`,
    runLengths(ink.alpha),
  );
  const at = out.reserve();
  out.writeStream(
    at,
    `${sheet} /Width 1 /Height 1 /ColorSpace /DeviceRGB /SMask ${mask.ref} 0 R`,
    Uint8Array.from(ink.color, (part) => Math.round(part * 255)),
  );
  return at;
}

/** Page resources with the parts that the markup uses, in the numbers of the output. */
function joinResources(
  out: Output,
  page: PdfPageModel,
  own: Readonly<Record<string, Readonly<Record<string, PdfRef>>>>,
): PdfDict {
  const file = page.source?.file;
  const deref = (value: PdfValue | undefined): PdfValue | undefined => {
    let now = value;
    for (let step = 0; isRef(now) && step < 16; step += 1) now = file?.objects.get(now.ref);
    return now;
  };
  const base = page.source ? deref(getField(page.source.dict, 'Resources')) : undefined;
  const entries: Record<string, PdfValue> = {};
  if (file && isDict(base)) {
    for (const [key, value] of Object.entries(base.entries)) {
      const group = deref(value);
      if (!own[key] || !isDict(group)) {
        entries[key] = out.adopt(value, file);
        continue;
      }
      entries[key] = dict(
        Object.fromEntries(
          Object.entries(group.entries).map(([at, one]) => [at, out.adopt(one, file)] as const),
        ),
      );
    }
  }
  for (const [key, group] of Object.entries(own)) {
    const known = entries[key];
    entries[key] = dict({ ...(isDict(known) ? known.entries : {}), ...group });
  }
  return dict(entries);
}

/** Only these say something about the document as a whole that its new pages may not keep. */
const DROPPED = new Set(['Type', 'Pages', 'Version', 'Extensions', 'Perms']);

/**
 * Writes the document as a new file. Pages that came from a file keep everything they had: fonts,
 * pictures, links, form fields; markup is drawn over them and kept beside, to be edited again.
 */
export function writePdf(doc: PdfDocumentModel): Uint8Array {
  if (doc.pages.some((page) => page.source?.file.encrypted))
    throw new Error('This PDF is protected and cannot be changed.');
  const out = new Output();
  const root = out.reserve();
  const tree = out.reserve();
  const info = out.reserve();

  const fonts: Record<string, PdfRef> = {};
  for (const [key, base] of FONTS) {
    const at = out.reserve();
    out.write(
      at,
      dict({
        Type: name('Font'),
        Subtype: name('Type1'),
        BaseFont: name(base),
        Encoding: name('WinAnsiEncoding'),
      }),
    );
    fonts[key] = at;
  }
  const states: Record<string, PdfRef> = {};
  for (const alpha of ALPHAS) {
    const at = out.reserve();
    out.write(at, dict({ Type: name('ExtGState'), ca: alpha / 100, CA: alpha / 100 }));
    states[`GS${alpha}`] = at;
  }
  const multiply = out.reserve();
  out.write(multiply, dict({ Type: name('ExtGState'), BM: name('Multiply') }));
  const prefixed = (group: Readonly<Record<string, PdfRef>>): Record<string, PdfRef> =>
    Object.fromEntries(
      Object.entries(group).map(([key, at]) => [`YV${key.replace('GS', 'G')}`, at]),
    );

  // Links and outlines name pages by their objects: they must find the new ones, or nothing.
  const files = new Set(doc.pages.flatMap((page) => (page.source ? [page.source.file] : [])));
  for (const file of files)
    for (const [id, value] of file.objects)
      if (isDict(value)) {
        const type = getField(value, 'Type');
        if (isName(type) && (type.name === 'Page' || type.name === 'Pages')) out.place(file, id, 0);
      }
  const refs = doc.pages.map(() => out.reserve());
  const placed = new Set<string>();
  const fileIds = new Map([...files].map((file, at) => [file, at] as const));
  doc.pages.forEach((page, at) => {
    const { source } = page;
    const ref = refs[at];
    if (!source || source.ref === undefined || !ref) return;
    const key = `${fileIds.get(source.file)}:${source.ref}`;
    if (placed.has(key)) return;
    placed.add(key);
    out.place(source.file, source.ref, ref.ref);
  });

  doc.pages.forEach((page, at) => {
    const ref = refs[at];
    if (!ref) return;
    const { source } = page;
    const entries: Record<string, PdfValue> = {};
    if (source)
      for (const [key, value] of Object.entries(source.dict.entries))
        if (!['Type', 'Parent', 'Contents', 'Resources', 'Rotate'].includes(key))
          entries[key] = isRef(value) ? out.adopt(value, source.file) : value;
    const content: PdfRef[] = [];
    const plain = (text: string): PdfRef => {
      const to = out.reserve();
      out.writeStream(to, '', ascii(text));
      return to;
    };
    if (source) {
      const { file, dict: held } = source;
      const had = getField(held, 'Contents');
      const list = isRef(had) ? file.objects.get(had.ref) : had;
      const parts = Array.isArray(list) ? list : had === undefined || had === null ? [] : [had];
      for (const part of parts) content.push(out.adopt(part, file));
    } else if (page.stream) {
      content.push(plain(page.stream));
    }

    let own: Record<string, Record<string, PdfRef>> = source
      ? {}
      : { Font: fonts, ExtGState: states };
    const before = [...content];
    let remarks: readonly PdfValue[] | null = null;
    if (page.markup.length > 0) {
      const { content: drawn, inks } = bakeMarkup(page);
      const resources = joinResources(out, page, own);
      const saved = out.reserve();
      out.writeStream(saved, '', new TextEncoder().encode(JSON.stringify(page.markup)));
      entries['YuzuMarkup'] = saved;
      entries['YuzuContents'] = before;
      entries['YuzuResources'] = resources;
      if (hasComments(page)) {
        const blank = out.reserve();
        out.writeStream(blank, '/Type /XObject /Subtype /Form /BBox [0 0 1 1]', new Uint8Array());
        const had = source ? getField(source.dict, 'Annots') : undefined;
        const list = isRef(had) && source ? source.file.objects.get(had.ref) : had;
        const kept =
          source && Array.isArray(list) ? list.map((one) => out.adopt(one, source.file)) : [];
        remarks = [...kept, ...commentsOf(page, blank)];
        entries['YuzuAnnots'] = kept;
      }
      // The page may leave its own space changed; the markup starts from a clean one.
      content.unshift(plain('q'));
      content.push(plain(`Q\n${drawn}`));
      own = {
        Font: { ...own['Font'], ...prefixed(fonts) },
        ExtGState: { ...own['ExtGState'], ...prefixed(states), [MULTIPLY]: multiply },
        ...(inks.length > 0
          ? { XObject: Object.fromEntries(inks.map((ink) => [ink.name, writeInk(out, ink)])) }
          : {}),
      };
    }
    // What came from the file is said in its numbers, the rest in those of the output.
    const kept = dict(
      Object.fromEntries(
        Object.entries(entries).map(
          ([key, value]) =>
            [
              key,
              source && !key.startsWith('Yuzu') && !isRef(value)
                ? out.adopt(value, source.file)
                : value,
            ] as const,
        ),
      ),
    );
    const left = page.origin?.x ?? 0;
    const bottom = page.origin?.y ?? 0;
    out.write(
      ref,
      dict({
        ...kept.entries,
        Type: name('Page'),
        Parent: tree,
        MediaBox: kept.entries['MediaBox'] ?? [
          left,
          bottom,
          left + page.width,
          bottom + page.height,
        ],
        ...(page.rotation === 0 ? {} : { Rotate: page.rotation }),
        Resources: joinResources(out, page, own),
        Contents: content,
        ...(remarks ? { Annots: remarks } : {}),
      }),
    );
  });

  out.write(tree, dict({ Type: name('Pages'), Kids: refs, Count: refs.length }));

  const [first] = files;
  const held: Record<string, PdfValue> = {};
  if (first)
    for (const [key, value] of Object.entries(first.catalog.entries))
      if (!DROPPED.has(key)) held[key] = out.adopt(value, first);
  out.write(root, dict({ ...held, Type: name('Catalog'), Pages: tree }));

  const facts: Record<string, PdfValue> = {};
  if (first)
    for (const [key, value] of Object.entries(first.info.entries))
      facts[key] = out.adopt(value, first);
  out.write(
    info,
    dict({
      ...facts,
      Title: encodePdfText(doc.title),
      Author: encodePdfText(doc.author),
      Subject: encodePdfText(doc.subject),
      ...(doc.keywords === undefined ? {} : { Keywords: encodePdfText(doc.keywords) }),
      Producer: 'YuzuOS Viewer',
    }),
  );
  return out.finish(root, info);
}
