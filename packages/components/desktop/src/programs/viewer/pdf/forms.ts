/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { toSeen } from '../select/words.js';
import { fieldLook, tickLook, type Looks } from './looks.js';
import {
  getField,
  isDict,
  isName,
  isRef,
  isStream,
  nameOf,
  type PdfDict,
  type PdfRef,
  type PdfValue,
} from './objects.js';
import { decodePdfText, encodePdfText } from './text.js';
import type { CropRect } from '../types.js';
import type { PdfDocumentModel, PdfFile, PdfPageModel } from './types.js';
import { writePdf } from './writer.js';

/** What the places of a page depend on. */
export type FormPage = Pick<PdfPageModel, 'width' | 'height' | 'rotation' | 'origin' | 'source'>;

export interface FieldOption {
  /** What the form sends. */
  readonly value: string;
  readonly label: string;
}

/** A place on a page to write in, to tick, or to choose from a list. */
export interface FormField {
  /** The number of its object. */
  readonly id: number;
  /** The object that keeps the value: one for all the places of a field. */
  readonly holder: number;
  readonly name: string;
  readonly kind: 'text' | 'check' | 'radio' | 'choice';
  /** On the page as it is seen, 0..1. */
  readonly box: CropRect;
  /** What is written, or the name of the tick that is on. */
  readonly value: string;
  /** The value that this tick stands for. */
  readonly on: string;
  readonly options: readonly FieldOption[];
  readonly lines: boolean;
  readonly secret: boolean;
  readonly fixed: boolean;
  /** Anything may be written where there is a list. */
  readonly open: boolean;
  readonly longest?: number;
  /** The size of its letters in points, 0 for one that fits. */
  readonly size: number;
}

type Entries = Readonly<Record<string, PdfValue>>;
const dict = (entries: Entries): PdfDict => ({ kind: 'dict', entries });

const finder =
  ({ objects }: Pick<PdfFile, 'objects'>) =>
  (value: PdfValue | undefined): PdfValue | undefined => {
    let now = value;
    for (let step = 0; isRef(now) && step < 16; step += 1) now = objects.get(now.ref);
    return now;
  };
type Find = ReturnType<typeof finder>;

/** A place and everything above it that it takes its own from. */
function chainOf(find: Find, id: number): readonly (readonly [number, PdfDict])[] {
  const chain: (readonly [number, PdfDict])[] = [];
  let at: number | undefined = id;
  while (at !== undefined && chain.length < 16) {
    const value = find({ kind: 'ref', ref: at, gen: 0 });
    if (!isDict(value)) break;
    chain.push([at, value]);
    const above = getField(value, 'Parent');
    at = isRef(above) ? above.ref : undefined;
  }
  return chain;
}

const wordsOf = (value: PdfValue | undefined): string =>
  typeof value === 'string' ? decodePdfText(value) : isName(value) ? value.name : '';

/** The name of the tick of a place: the look that it has besides that of nothing. */
function tickOf(find: Find, place: PdfDict): string {
  const looks = find(getField(place, 'AP'));
  const plain = isDict(looks) ? find(getField(looks, 'N')) : undefined;
  const names = isDict(plain) ? Object.keys(plain.entries) : [];
  return names.find((name) => name !== 'Off') ?? 'Yes';
}

function boxOf(find: Find, place: PdfDict): readonly [number, number, number, number] | null {
  const rect = find(getField(place, 'Rect'));
  if (!Array.isArray(rect)) return null;
  const [a, b, c, d] = rect.map(find).filter((one) => typeof one === 'number');
  if (a === undefined || b === undefined || c === undefined || d === undefined) return null;
  return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
}

function placesOf(find: Find, page: FormPage): readonly number[] {
  const list = page.source ? find(getField(page.source.dict, 'Annots')) : undefined;
  return Array.isArray(list) ? list.flatMap((one) => (isRef(one) ? [one.ref] : [])) : [];
}

function fieldOf(find: Find, page: FormPage, id: number, common: PdfDict): FormField | null {
  const chain = chainOf(find, id);
  const place = chain[0]?.[1];
  if (!place || nameOf(find(getField(place, 'Subtype'))) !== 'Widget') return null;
  const own = (key: string): PdfValue | undefined => {
    for (const [, one] of chain) {
      const value = find(getField(one, key));
      if (value !== undefined && value !== null) return value;
    }
    return undefined;
  };
  const numberOf = (value: PdfValue | undefined): number => (typeof value === 'number' ? value : 0);
  const type = nameOf(own('FT'));
  const flags = numberOf(own('Ff'));
  const has = (bit: number): boolean => (flags & (1 << (bit - 1))) !== 0;
  // 17 is a button that only does something; hidden places are not shown, whatever they hold.
  const pushed = type === 'Btn' && has(17);
  const rect = boxOf(find, place);
  if (!rect || pushed || !['Tx', 'Btn', 'Ch'].includes(type)) return null;
  if ((numberOf(find(getField(place, 'F'))) & 0b100010) !== 0) return null;
  const [left, bottom, right, top] = rect;
  const [x, y] = [page.origin?.x ?? 0, page.origin?.y ?? 0];
  const a = toSeen(page, { x: left - x, y: page.height - (top - y) });
  const b = toSeen(page, { x: right - x, y: page.height - (bottom - y) });
  const box = {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
  if (box.width <= 0 || box.height <= 0) return null;
  const list = own('Opt');
  const options = (type === 'Ch' && Array.isArray(list) ? list : []).map((entry): FieldOption => {
    const one = find(entry);
    if (!Array.isArray(one)) return { value: wordsOf(one), label: wordsOf(one) };
    const value = wordsOf(find(one[0]));
    return { value, label: wordsOf(find(one[1])) || value };
  });
  const letters = own('DA') ?? find(getField(common, 'DA'));
  const size = typeof letters === 'string' ? /([\d.]+)\s+Tf/.exec(letters)?.[1] : undefined;
  const longest = own('MaxLen');
  const held = own('V');
  // Several may be chosen in some lists: the first of them stands for all.
  const value = Array.isArray(held) ? find(held[0]) : held;
  const names = chain.flatMap(([, one]) => wordsOf(find(getField(one, 'T'))) || []).toReversed();
  return {
    id,
    holder: chain.find(([, one]) => getField(one, 'T') !== undefined)?.[0] ?? id,
    name: wordsOf(own('TU')) || names.join('.'),
    kind: type === 'Tx' ? 'text' : type === 'Ch' ? 'choice' : has(16) ? 'radio' : 'check',
    box,
    value: wordsOf(value),
    on: type === 'Btn' ? tickOf(find, place) : '',
    options,
    lines: type === 'Tx' && has(13),
    secret: type === 'Tx' && has(14),
    fixed: has(1),
    open: type === 'Ch' && has(18) && has(19),
    ...(typeof longest === 'number' ? { longest } : {}),
    size: Number(size ?? 0),
  };
}

function formOf(file: PdfFile, find: Find): PdfDict | null {
  const form = file.encrypted ? undefined : find(getField(file.catalog, 'AcroForm'));
  return isDict(form) ? form : null;
}

/** The places of a page that can be filled in, in the order that the file has them. */
export function fieldsOf(page: FormPage): readonly FormField[] {
  const file = page.source?.file;
  if (!file) return [];
  const find = finder(file);
  const form = formOf(file, find);
  if (!form) return [];
  return placesOf(find, page).flatMap((id) => fieldOf(find, page, id, form) ?? []);
}

/** The file with other objects in it. Its pages are those of the document, once each. */
function fileWith(
  pdf: PdfDocumentModel,
  file: PdfFile,
  objects: ReadonlyMap<number, PdfValue>,
  catalog: PdfDict,
): PdfDocumentModel {
  const places = [
    ...new Set(pdf.pages.flatMap(({ source }) => (source?.file === file ? [source.index] : []))),
  ].toSorted((a, b) => a - b);
  let paper: Uint8Array | null = null;
  const next: PdfFile = {
    ...file,
    objects,
    catalog,
    first: file.first ?? file,
    paper: () => (paper ??= writePdf({ title: '', author: '', subject: '', pages: sheets })),
  };
  const move = (page: PdfPageModel): PdfPageModel =>
    page.source?.file === file
      ? {
          ...page,
          source: { ...page.source, file: next, index: places.indexOf(page.source.index) },
        }
      : page;
  const pages = pdf.pages.map(move);
  const sheets = places.flatMap((_, index) => {
    const page = pages.find(({ source }) => source?.file === next && source.index === index);
    return page ? [{ ...page, markup: [] }] : [];
  });
  return { ...pdf, pages, ...(pdf.file === file ? { file: next } : {}) };
}

/** Writes a value into a field, in all the places where it stands. */
export function fillField(
  pdf: PdfDocumentModel,
  page: FormPage,
  field: FormField,
  value: string,
): PdfDocumentModel {
  const file = page.source?.file;
  if (!file || field.fixed) return pdf;
  const find = finder(file);
  const form = formOf(file, find);
  const holder = find({ kind: 'ref', ref: field.holder, gen: 0 });
  if (!form || !isDict(holder)) return pdf;

  const objects = new Map(file.objects);
  let last = Math.max(0, ...objects.keys());
  const add = (one: PdfValue): PdfRef => {
    last += 1;
    objects.set(last, one);
    return { kind: 'ref', ref: last, gen: 0 };
  };
  const change = (id: number, patch: Entries): void => {
    const was = objects.get(id);
    if (isDict(was)) objects.set(id, dict({ ...was.entries, ...patch }));
  };

  const ticks = field.kind === 'check' || field.kind === 'radio';
  change(field.holder, {
    V: ticks ? { kind: 'name', name: value || 'Off' } : encodePdfText(value),
    ...(field.kind === 'choice' ? { I: null } : {}),
  });
  const kids = find(getField(holder, 'Kids'));
  const places = Array.isArray(kids)
    ? kids.flatMap((kid) => (isRef(kid) ? [kid.ref] : []))
    : [field.holder];
  const label = field.options.find((one) => one.value === value)?.label ?? value;
  for (const id of places) {
    const place = objects.get(id);
    const box = isDict(place) ? boxOf(find, place) : null;
    if (!isDict(place) || !box) continue;
    const looks: Looks = { add, find, place, common: form, box };
    if (ticks) {
      const on = tickOf(find, place);
      const known = find(getField(place, 'AP'));
      const plain = isDict(known) ? find(getField(known, 'N')) : undefined;
      const has = isDict(plain) && isStream(find(plain.entries[on]));
      change(id, {
        AS: { kind: 'name', name: value === on ? on : 'Off' },
        ...(has ? {} : { AP: dict({ N: tickLook(looks, on, field.kind === 'radio') }) }),
      });
    } else change(id, { AP: dict({ N: fieldLook(looks, field, label) }) });
  }

  // A form of the other kind beside this one would win, and it knows nothing of the value.
  const { XFA: _, NeedAppearances: __, ...kept } = form.entries;
  const at = getField(file.catalog, 'AcroForm');
  if (isRef(at)) objects.set(at.ref, dict(kept));
  const catalog = isRef(at)
    ? file.catalog
    : dict({ ...file.catalog.entries, AcroForm: dict(kept) });
  return fileWith(pdf, file, objects, catalog);
}
