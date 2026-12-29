/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { extractPdfPageText, renderPdfPageContent } from './content.js';
import { unlockPdf } from './lock.js';
import { parsePdf } from './parser.js';
import {
  effectivePageSize,
  normalizeRotation,
  type PdfDocumentModel,
  type PdfFile,
  type PdfPageModel,
  type PdfTextSpan,
} from './types.js';

type Reader = typeof import('pdfjs-dist');

/** A page as it was drawn, before markup. */
export type Paper = HTMLCanvasElement;

/** The side of a picture of a page, however near it is looked at. */
const LONGEST = 4096;
/** Pages that stay drawn: those around the one that is read, and small ones of a sidebar. */
const KEPT = 48;

let reader: Promise<Reader> | undefined;
/** Large, so it is read with the first document. It works in this thread and needs no other file. */
const readerOf = (): Promise<Reader> =>
  (reader ??= (async () => {
    // The worker has no types of its own.
    const worker: unknown = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs' as string);
    Reflect.set(globalThis, 'pdfjsWorker', worker);
    return import('pdfjs-dist/legacy/build/pdf.mjs');
  })());

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}

interface Sheet {
  canvas: HTMLCanvasElement | null;
  context: CanvasRenderingContext2D | null;
}
/** Canvases of the host that we are in: a page, or the engine with its own. */
class Canvases {
  create(width: number, height: number): Sheet {
    const canvas = makeCanvas(width, height);
    return { canvas, context: canvas.getContext('2d') };
  }
  reset({ canvas }: Sheet, width: number, height: number): void {
    if (!canvas) return;
    canvas.width = Math.max(1, Math.ceil(width));
    canvas.height = Math.max(1, Math.ceil(height));
  }
  destroy(sheet: Sheet): void {
    if (sheet.canvas) this.reset(sheet, 1, 1);
    sheet.canvas = null;
    sheet.context = null;
  }
}

const documents = new WeakMap<PdfFile, Promise<PDFDocumentProxy>>();
const opened = (bytes: Uint8Array, password?: string): Promise<PDFDocumentProxy> =>
  readerOf().then(
    ({ getDocument }) =>
      getDocument({
        // It takes the bytes for itself, and we save from them.
        data: new Uint8Array(bytes),
        CanvasFactory: Canvases,
        useSystemFonts: true,
        ...(password === undefined ? {} : { password }),
        verbosity: 0,
      }).promise,
  );
function documentOf(file: PdfFile, password?: string): Promise<PDFDocumentProxy> {
  const known = documents.get(file);
  if (known) return known;
  const next = opened(file.paper(), password);
  documents.set(file, next);
  return next;
}

const canDraw = (): boolean =>
  typeof document !== 'undefined' && document.createElement('canvas').getContext('2d') !== null;

/** The document wants a password, or another one than it was given. */
export class PdfLockedError extends Error {
  constructor(options?: ErrorOptions) {
    super('This PDF is locked with a password.', options);
    this.name = 'PdfLockedError';
  }
}

export interface OpenedPdf {
  readonly pdf: PdfDocumentModel;
  /** The password that the file is to be saved with again. */
  readonly password: string | null;
}

/**
 * Opens a document. With the password of its owner it can be changed as any other; one that is
 * protected without a password, or in an older way, can only be read.
 */
export async function openPdf(bytes: Uint8Array, password?: string): Promise<OpenedPdf> {
  const model = await parsePdf(bytes);
  const file = model.pages[0]?.source?.file ?? model.file;
  if (!file?.encrypted) return { pdf: model, password: null };
  if (password !== undefined) {
    const plain = await unlockPdf(bytes, password);
    if (plain) return { pdf: await parsePdf(plain), password };
  }
  if (!canDraw()) return { pdf: model, password: null };
  let proxy: PDFDocumentProxy;
  try {
    proxy = await documentOf(file, password);
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException')
      throw new PdfLockedError({ cause: error });
    throw error;
  }
  const pages: PdfPageModel[] = [];
  for (let index = 0; index < proxy.numPages; index += 1) {
    const page = await proxy.getPage(index + 1);
    const { width, height } = page.getViewport({ scale: 1, rotation: 0 });
    pages.push({
      id: `page-${index + 1}`,
      width,
      height,
      rotation: normalizeRotation(page.rotate),
      stream: '',
      source: { file, index, ref: undefined, dict: { kind: 'dict', entries: {} } },
      markup: [],
    });
  }
  return { pdf: { ...model, pages }, password: null };
}

const drawn = new Map<string, Promise<Paper | null>>();
const names = new WeakMap<PdfFile, number>();
let lastName = 0;
const nameOf = (file: PdfFile): number => {
  const name = names.get(file) ?? (lastName += 1);
  names.set(file, name);
  return name;
};

async function draw(page: PdfPageModel, scale: number): Promise<Paper | null> {
  const { source } = page;
  if (!canDraw()) return null;
  const size = effectivePageSize(page);
  const canvas = makeCanvas(size.width * scale, size.height * scale);
  const context = canvas.getContext('2d');
  if (!context) return null;
  const own = (): Paper => {
    renderPdfPageContent(context, page, scale);
    return canvas;
  };
  if (!source) return own();
  try {
    const proxy = await documentOf(source.file);
    const sheet = await proxy.getPage(source.index + 1);
    const viewport = sheet.getViewport({ scale, rotation: page.rotation });
    await sheet.render({ canvas: null, canvasContext: context, viewport }).promise;
    return canvas;
  } catch (error) {
    // What the reader cannot make out is shown as far as its plain content goes.
    if (page.stream === '') throw error;
    return own();
  }
}

/** Draws a page without its markup, or takes it as it was drawn before. */
export function paperOf(page: PdfPageModel, wanted: number): Promise<Paper | null> {
  const size = effectivePageSize(page);
  const scale = Math.min(wanted, LONGEST / Math.max(size.width, size.height));
  const from = page.source
    ? `${nameOf(page.source.file)}:${page.source.index}`
    : `${page.id}:${page.width}x${page.height}`;
  const key = `${from}@${scale.toFixed(3)}/${page.rotation}`;
  const known = drawn.get(key);
  const next = known ?? draw(page, scale);
  // The one that was wanted last is the last to go.
  drawn.delete(key);
  drawn.set(key, next);
  if (!known) next.catch(() => drawn.delete(key));
  for (const old of drawn.keys()) {
    if (drawn.size <= KEPT) break;
    drawn.delete(old);
  }
  return next;
}

/** The page as a picture once it is drawn; until then the last one of it that there was. */
export function usePaper(page: PdfPageModel | undefined, scale: number): Paper | null {
  const [shown, setShown] = React.useState<{ readonly id: string; readonly paper: Paper } | null>(
    null,
  );
  // A form that is filled in is the same page all the while.
  const base = page?.source && nameOf(page.source.file.first ?? page.source.file);
  const id = page && `${base ?? ''}:${page.id}:${page.rotation}`;
  const latest = React.useRef(page);
  latest.current = page;
  const inner = page?.source;
  React.useEffect(() => {
    const now = latest.current;
    if (!now || id === undefined) return undefined;
    let wanted = true;
    paperOf(now, scale).then(
      (paper) => {
        if (wanted && paper) setShown({ id, paper });
      },
      () => undefined,
    );
    return () => {
      wanted = false;
    };
  }, [id, inner, scale]);
  return shown !== null && shown.id === id ? shown.paper : null;
}

const read = new WeakMap<object, Promise<readonly PdfTextSpan[]>>();

/** The lines of a page and where they are: on the page as it lies in the file. Read once. */
export function wordsOn(page: PdfPageModel): Promise<readonly PdfTextSpan[]> {
  // What is written over a page makes another page of it, but its text stays.
  const key = page.source ?? page;
  const known = read.get(key);
  if (known) return known;
  const made = textOf(page);
  read.set(key, made);
  made.catch(() => read.delete(key));
  return made;
}

async function textOf(page: PdfPageModel): Promise<readonly PdfTextSpan[]> {
  if (!page.source || !canDraw()) return extractPdfPageText(page);
  const proxy = await documentOf(page.source.file);
  const sheet = await proxy.getPage(page.source.index + 1);
  const viewport = sheet.getViewport({ scale: 1, rotation: 0 });
  const { items } = await sheet.getTextContent();
  return items.flatMap((item) => {
    if (!('str' in item) || item.str.trim() === '') return [];
    const [, , , , x, y] = item.transform.map(Number);
    const [left, top] = viewport.convertToViewportPoint(x ?? 0, y ?? 0).map(Number);
    const height = item.height || 10;
    return [
      {
        text: item.str,
        x: left ?? 0,
        y: (top ?? 0) - height * 0.85,
        width: item.width,
        height: height * 1.15,
        fontSize: height,
      },
    ];
  });
}
