/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { getField, isDict, isRef, nameOf, type PdfDict, type PdfValue } from './objects.js';
import { decodePdfText } from './text.js';
import type { PdfDocumentModel, PdfFile } from './types.js';

/** One line of the contents of a document. */
export interface Chapter {
  readonly title: string;
  readonly file: PdfFile;
  /** The object of the page it leads to, or its place in the file as it was. */
  readonly page: { readonly ref: number } | { readonly index: number } | null;
  readonly children: readonly Chapter[];
  /** Whether its author left it unfolded. */
  readonly open: boolean;
}

/** Contents that go round in a circle or are endless belong to a damaged file. */
const MOST = 5000;
const DEEPEST = 32;

export function outlineOf(file: PdfFile): readonly Chapter[] {
  if (file.encrypted) return [];
  const deref = (value: PdfValue | undefined): PdfValue | undefined => {
    let found = value;
    for (let step = 0; step < 16 && isRef(found); step += 1) found = file.objects.get(found.ref);
    return isRef(found) ? undefined : found;
  };
  const field = (dict: PdfDict, key: string): PdfValue | undefined => deref(getField(dict, key));

  /** Looks for a name in a tree of names. */
  const named = (value: PdfValue | undefined, name: string, depth = 0): PdfValue | undefined => {
    const node = deref(value);
    if (!isDict(node) || depth > DEEPEST) return undefined;
    const names = field(node, 'Names');
    if (Array.isArray(names))
      for (let at = 0; at + 1 < names.length; at += 2)
        if (deref(names[at]) === name) return deref(names[at + 1]);
    const kids = field(node, 'Kids');
    if (Array.isArray(kids))
      for (const kid of kids) {
        const found = named(kid, name, depth + 1);
        if (found !== undefined) return found;
      }
    return undefined;
  };
  const pageAt = (value: PdfValue | undefined, depth = 0): Chapter['page'] => {
    const place = deref(value);
    if (depth > 4) return null;
    if (Array.isArray(place)) {
      const [page] = place;
      if (isRef(page)) return { ref: page.ref };
      return typeof page === 'number' ? { index: page } : null;
    }
    if (isDict(place)) return pageAt(getField(place, 'D'), depth + 1);
    const name = typeof place === 'string' ? place : nameOf(place);
    if (name === '') return null;
    const old = field(file.catalog, 'Dests');
    const tree = field(file.catalog, 'Names');
    const found =
      (isDict(old) ? getField(old, name) : undefined) ??
      (isDict(tree) ? named(getField(tree, 'Dests'), name) : undefined);
    return found === undefined ? null : pageAt(found, depth + 1);
  };

  const seen = new Set<PdfDict>();
  const list = (value: PdfValue | undefined, depth: number): readonly Chapter[] => {
    const out: Chapter[] = [];
    let item = deref(value);
    while (isDict(item) && !seen.has(item) && seen.size < MOST && depth < DEEPEST) {
      seen.add(item);
      const title = field(item, 'Title');
      const action = field(item, 'A');
      const count = field(item, 'Count');
      out.push({
        title: typeof title === 'string' ? decodePdfText(title).replace(/\s+/g, ' ').trim() : '',
        file,
        page: pageAt(
          getField(item, 'Dest') ??
            (isDict(action) && nameOf(field(action, 'S')) === 'GoTo'
              ? getField(action, 'D')
              : undefined),
        ),
        children: list(getField(item, 'First'), depth + 1),
        open: typeof count === 'number' && count > 0,
      });
      item = field(item, 'Next');
    }
    return out;
  };
  const root = field(file.catalog, 'Outlines');
  return isDict(root) ? list(getField(root, 'First'), 0) : [];
}

/** Where the page of a chapter is now; −1 when it is not in the document any more. */
export function pageOf({ page, file }: Chapter, { pages }: PdfDocumentModel): number {
  if (!page) return -1;
  return pages.findIndex(
    ({ source }) =>
      source?.file === file &&
      ('ref' in page ? source.ref === page.ref : source.index === page.index),
  );
}

/** The chapter that a page belongs to: the last one that begins on it or before it. */
export function chapterAt(
  chapters: readonly Chapter[],
  pdf: PdfDocumentModel,
  pageIndex: number,
): Chapter | null {
  let best: Chapter | null = null;
  let begins = -1;
  const look = (list: readonly Chapter[]): void => {
    for (const chapter of list) {
      const at = pageOf(chapter, pdf);
      if (at >= 0 && at <= pageIndex && at > begins) {
        best = chapter;
        begins = at;
      }
      look(chapter.children);
    }
  };
  look(chapters);
  return best;
}
