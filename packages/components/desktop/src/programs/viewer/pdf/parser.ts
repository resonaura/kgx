/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { decodeStream, readPdfObjects } from './file.js';
import {
  getField,
  isDict,
  isRef,
  isStream,
  nameOf,
  type PdfDict,
  type PdfValue,
} from './objects.js';
import { decodePdfText } from './text.js';
import {
  normalizeRotation,
  type MarkupItem,
  type PdfDocumentModel,
  type PdfFile,
  type PdfPageModel,
} from './types.js';
import { writePdf } from './writer.js';

const EMPTY: PdfDict = { kind: 'dict', entries: {} };
/** What a page takes from the nodes above it. */
const INHERITED = ['Resources', 'MediaBox', 'CropBox', 'Rotate'] as const;

function parseMarkupJson(raw: string): readonly MarkupItem[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is MarkupItem =>
        typeof item === 'object' &&
        item !== null &&
        'id' in item &&
        typeof item.id === 'string' &&
        'kind' in item &&
        typeof item.kind === 'string',
    );
  } catch {
    return [];
  }
}

type Box = readonly [number, number, number, number];

/** The visible part of a page: its crop box, within the sheet. */
function boxOf(sheet: PdfValue | undefined, crop: PdfValue | undefined): Box {
  const read = (value: PdfValue | undefined): Box | null => {
    if (!Array.isArray(value)) return null;
    const [a, b, c, d] = value.filter((one): one is number => typeof one === 'number');
    if (a === undefined || b === undefined || c === undefined || d === undefined) return null;
    const box: Box = [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
    return box[2] - box[0] > 0 && box[3] - box[1] > 0 ? box : null;
  };
  const whole = read(sheet) ?? [0, 0, 612, 792];
  const cut = read(crop);
  if (!cut) return whole;
  const box: Box = [
    Math.max(whole[0], cut[0]),
    Math.max(whole[1], cut[1]),
    Math.min(whole[2], cut[2]),
    Math.min(whole[3], cut[3]),
  ];
  return box[2] > box[0] && box[3] > box[1] ? box : whole;
}

/** Reads a PDF into a model that can be edited and saved with everything the file holds. */
export async function parsePdf(bytes: Uint8Array): Promise<PdfDocumentModel> {
  const { objects, trailer, deref } = await readPdfObjects(bytes);
  const field = (dict: PdfDict, key: string): PdfValue | undefined => deref(getField(dict, key));
  const encrypted = trailer['Encrypt'] !== undefined && trailer['Encrypt'] !== null;

  let catalog = deref(trailer['Root']);
  if (!isDict(catalog))
    catalog = [...objects.values()].findLast(
      (value) => isDict(value) && nameOf(getField(value, 'Type')) === 'Catalog',
    );
  if (!isDict(catalog)) throw new Error('This is not a PDF, or the file is damaged.');
  const infoValue = deref(trailer['Info']);
  const info = isDict(infoValue) ? infoValue : EMPTY;

  const pages: PdfPageModel[] = [];
  let baked = false;
  let paper: Uint8Array | null = null;
  const file: PdfFile = {
    objects,
    catalog,
    info,
    encrypted,
    paper: () => {
      paper ??= baked
        ? writePdf({
            title: '',
            author: '',
            subject: '',
            pages: pages.map((page) => ({ ...page, markup: [] })),
          })
        : bytes;
      return paper;
    },
  };

  const streamText = async (value: PdfValue | undefined): Promise<string> => {
    const found = deref(value);
    if (isStream(found)) {
      const data = await decodeStream(found).catch(() => new Uint8Array());
      return new TextDecoder('latin1').decode(data);
    }
    if (!Array.isArray(found)) return '';
    const parts: string[] = [];
    for (const one of found) parts.push(await streamText(one));
    return parts.join('\n');
  };

  const seen = new Set<number>();
  const collect = async (
    value: PdfValue | undefined,
    above: Readonly<Record<string, PdfValue>>,
  ): Promise<void> => {
    const node = deref(value);
    if (!isDict(node)) return;
    const passed: Record<string, PdfValue> = { ...above };
    for (const key of INHERITED) {
      const own = node.entries[key];
      if (own !== undefined) passed[key] = own;
    }
    const kids = field(node, 'Kids');
    if (Array.isArray(kids)) {
      if (isRef(value)) {
        if (seen.has(value.ref)) return;
        seen.add(value.ref);
      }
      for (const kid of kids) await collect(kid, passed);
      return;
    }
    const type = nameOf(field(node, 'Type'));
    if (type !== 'Page' && type !== '') return;

    const entries: Record<string, PdfValue> = { ...node.entries, ...passed };
    const saved = field(node, 'YuzuMarkup');
    let markup: readonly MarkupItem[] = [];
    if (isStream(saved)) {
      markup = parseMarkupJson(new TextDecoder().decode(await decodeStream(saved)));
      // The page as it was before the markup was drawn into it.
      entries['Contents'] = entries['YuzuContents'] ?? null;
      entries['Resources'] = entries['YuzuResources'] ?? EMPTY;
      if (entries['YuzuAnnots'] !== undefined) entries['Annots'] = entries['YuzuAnnots'];
      baked = true;
    }
    for (const key of ['YuzuMarkup', 'YuzuAnnots', 'YuzuContents', 'YuzuResources'])
      delete entries[key];

    const [left, bottom, right, top] = boxOf(deref(entries['MediaBox']), deref(entries['CropBox']));
    const turn = deref(entries['Rotate']);
    pages.push({
      id: `page-${pages.length + 1}`,
      width: right - left,
      height: top - bottom,
      rotation: normalizeRotation(typeof turn === 'number' ? turn : 0),
      stream: encrypted ? '' : await streamText(entries['Contents']),
      ...(left !== 0 || bottom !== 0 ? { origin: { x: left, y: bottom } } : {}),
      source: {
        file,
        index: pages.length,
        ref: isRef(value) ? value.ref : undefined,
        dict: { kind: 'dict', entries },
      },
      markup,
    });
  };
  await collect(getField(catalog, 'Pages'), {});

  const text = (key: string): string => {
    const value = encrypted ? undefined : field(info, key);
    return typeof value === 'string' ? decodePdfText(value) : '';
  };
  // The pages of a protected file may be in a part that only its own cipher opens.
  if (pages.length === 0 && !encrypted) throw new Error('This PDF has no pages, or it is damaged.');
  return {
    title: text('Title'),
    author: text('Author'),
    subject: text('Subject'),
    keywords: text('Keywords'),
    pages,
    file,
  };
}
