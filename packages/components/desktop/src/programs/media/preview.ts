/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { openDocumentBytes } from '../editor/formats/index.js';
import { detectDocument } from '../editor/model/detect.js';
import { blockText } from '../editor/model/runs.js';
import { parseMarkdownForPreview } from '../editor/view/preview.js';
import type { PageItem } from '../editor/view/page.js';
import { openPdf } from '../viewer/pdf/paper.js';
import type { PdfDocumentModel } from '../viewer/pdf/types.js';
import { fileOf, framesOf } from './formats/index.js';
import { parseClip, type CinemaClip } from './clips.js';
import { audioMime, bytesToDataUrl, mediaKindOf, mimeOf } from './types.js';

export type Preview =
  | { readonly kind: 'audio'; readonly source: Uint8Array | string }
  | { readonly kind: 'movie'; readonly path: string }
  | { readonly kind: 'folder' }
  | { readonly kind: 'app' }
  | { readonly kind: 'image'; readonly src: string }
  | { readonly kind: 'video'; readonly clip: CinemaClip | null; readonly bytes: Uint8Array }
  | { readonly kind: 'pdf'; readonly doc: PdfDocumentModel }
  | { readonly kind: 'page'; readonly items: readonly PageItem[]; readonly cut: boolean }
  | {
      readonly kind: 'code';
      readonly text: string;
      readonly language: string;
      readonly cut: boolean;
    }
  | { readonly kind: 'other' };

/** What is looked at in passing. The whole of it is for the program that opens it. */
const PARTS = 400;
const LINES = 1200;
const DOCUMENT = /\.(rtf|docx?|odt|html?|xhtml)$/i;
export const isDocument = (name: string): boolean => DOCUMENT.test(name);
const MARKDOWN = /\.(md|markdown|mdx)$/i;

/** Letters and signs only: a file of an unknown kind that has them is a text. */
function looksLikeText(bytes: Uint8Array): boolean {
  const start = bytes.subarray(0, 4096);
  if (start.length === 0 || start.includes(0)) return false;
  // A letter may be cut in the middle at the end of the part.
  const text = new TextDecoder().decode(start).slice(0, -1);
  return !text.includes('\uFFFD');
}

const isWritten = (item: PageItem): boolean =>
  item.type !== 'text' || blockText(item).trim() !== '';

export async function previewOf(name: string, bytes: Uint8Array): Promise<Preview> {
  if (audioMime(name)) return { kind: 'audio', source: bytes };
  const kind = mediaKindOf(name);
  const frames = kind === 'image' ? await framesOf(bytes, name) : null;
  const [first] = frames ?? [];
  if (first) {
    const file = fileOf(first);
    return { kind: 'image', src: bytesToDataUrl(file.bytes, file.mime) };
  }
  if (kind === 'image') return { kind, src: bytesToDataUrl(bytes, mimeOf(name)) };
  if (kind === 'video') return { kind, clip: parseClip(bytes), bytes };
  if (kind === 'pdf') return { kind, doc: (await openPdf(bytes)).pdf };
  if (DOCUMENT.test(name)) {
    const { blocks } = await openDocumentBytes(name, bytes);
    return { kind: 'page', items: blocks.slice(0, PARTS), cut: blocks.length > PARTS };
  }
  if (kind !== 'text' && !looksLikeText(bytes)) return { kind: 'other' };
  const text = new TextDecoder().decode(bytes);
  if (MARKDOWN.test(name)) {
    const items = parseMarkdownForPreview(text);
    return { kind: 'page', items: items.slice(0, PARTS), cut: items.length > PARTS };
  }
  const lines = text.split(/\r?\n/);
  return {
    kind: 'code',
    text: lines.slice(0, LINES).join('\n'),
    language: detectDocument(name, text.slice(0, 20_000)).language,
    cut: lines.length > LINES,
  };
}

/** The first words of a document, for a small picture of it. */
export async function linesOf(name: string, bytes: Uint8Array): Promise<readonly string[]> {
  if (DOCUMENT.test(name)) {
    const { blocks } = await openDocumentBytes(name, bytes);
    return blocks
      .filter(isWritten)
      .slice(0, 10)
      .map((block) =>
        block.type === 'table' ? (block.rows[0] ?? []).join('  ') : blockText(block),
      );
  }
  return new TextDecoder()
    .decode(bytes.subarray(0, 1024))
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 10);
}
