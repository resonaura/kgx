/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { parseClip } from '../media/clips.js';
import { keywordsOf } from '../media/keywords.js';
import { shotOf, type Shot } from '../media/shot.js';
import type { MediaEntry } from '../media/types.js';
import { decodeImageBytes } from './decode.js';
import type { DecodedBitmap } from './image-ops.js';
import type { MaskOutline } from './select/outline.js';
import { cutSpan, type WordRange } from './select/words.js';
import { mapMarkup, turned } from './markup/map.js';
import { openPdf, wordsOn } from './pdf/paper.js';
import { normalizeRotation, type PdfDocumentModel, type PdfTextSpan } from './pdf/types.js';
import { createBlankPdfPage } from './pdf/writer.js';
import { DEFAULT_PHOTO_EDIT, isPhotoEdited } from './presets.js';
import type { ExportFormat } from './export.js';
import type { CinemaClip } from '../media/clips.js';
import type { MediaKind } from '../media/types.js';
import {
  MARK_COLORS,
  type Quad,
  type TextMark,
  DEFAULT_MARKUP_STYLE,
  type CropRect,
  type InspectorTab,
  type SidebarMode,
  type MarkupStyle,
  type PhotoEditState,
  type PixelMask,
  type RgbHistogram,
  type SavedSignature,
} from './types.js';
import type { Phrase } from '../../locale/phrase.js';

export interface PdfSearchMatch {
  readonly pageIndex: number;
  readonly span: PdfTextSpan;
  /** What stands on the line around it. */
  readonly before: string;
  readonly after: string;
}

/** A chosen part of a photo. While it is `loose` it is still pulled at, and has no outline. */
export interface PickState {
  readonly mask: PixelMask;
  readonly outline: MaskOutline;
  readonly loose: boolean;
}

export interface TextPromptState {
  readonly kind: 'text' | 'note';
  readonly x: number;
  readonly y: number;
  readonly value: string;
  /** What is written again. */
  readonly id?: string;
}

export interface AboutPicture {
  readonly shot: Shot | null;
  readonly keywords: readonly string[];
}
const NOTHING: AboutPicture = { shot: null, keywords: [] };

export interface ChosenWords {
  readonly page: string;
  readonly range: WordRange;
  /** Where they are on the page as it is seen. */
  readonly quads: readonly Quad[];
}

export interface ViewerTab {
  readonly id: number;
  /** Of the document in it, while the tab is not the one that is shown. */
  readonly name: string;
}

export interface ViewerState {
  readonly tab: number;
  readonly tabs: readonly ViewerTab[];
  readonly activeId: string | null;
  readonly name: string;
  readonly kind: MediaKind;
  readonly size: number;
  readonly modified?: number;
  readonly folder: string;
  readonly siblings: readonly MediaEntry[];
  readonly loading: boolean;
  readonly error: string | null;
  /** It wants a password, and one that was given may have been wrong. */
  readonly locked: { readonly wrong: boolean } | null;
  /** What the document was opened with, and is saved with again. */
  readonly password: string | null;
  readonly notice: Phrase | null;
  readonly dirty: boolean;
  readonly revision: number;
  readonly bitmap: DecodedBitmap | null;
  /** What the file of a picture says of it, besides the picture. */
  readonly about: AboutPicture;
  readonly photoEdit: PhotoEditState;
  readonly histogram: RgbHistogram | null;
  readonly comparing: boolean;
  /** Shown as it came, without the edit, as long as this is held. */
  readonly original: boolean;
  readonly splitPos: number;
  readonly cropping: boolean;
  readonly cropDraft: CropRect;
  /** The width of the frame by its height, when it is to stay so. */
  readonly cropShape: number | null;
  readonly clip: CinemaClip | null;
  readonly videoBytes: Uint8Array | null;
  readonly moviePath: string | null;
  readonly videoSize: { readonly width: number; readonly height: number } | null;
  readonly playing: boolean;
  readonly time: number;
  readonly duration: number;
  readonly muted: boolean;
  readonly volume: number;
  readonly loop: boolean;
  readonly rate: number;
  readonly pdf: PdfDocumentModel | null;
  readonly pageIndex: number;
  readonly pdfSearchOpen: boolean;
  readonly pdfSearchQuery: string;
  readonly pdfMatches: readonly PdfSearchMatch[];
  readonly pdfMatchIndex: number;
  readonly textContent: string | null;
  /** The text of the page that is shown. */
  readonly letters: { readonly page: string; readonly spans: readonly PdfTextSpan[] } | null;
  /** What is chosen of it. */
  readonly words: ChosenWords | null;
  readonly textMark: TextMark;
  readonly markColor: string;
  /** Everything that is chosen is marked at once. */
  readonly marking: boolean;
  readonly sidebar: boolean;
  readonly sidebarMode: SidebarMode;
  readonly contactSheet: boolean;
  readonly inspector: boolean;
  readonly inspectorTab: InspectorTab;
  readonly markupOpen: boolean;
  readonly markupStyle: MarkupStyle;
  readonly selectedMarkupId: string | null;
  readonly pick: PickState | null;
  readonly signatures: readonly SavedSignature[];
  readonly activeSignatureId: string;
  readonly signaturePadOpen: boolean;
  readonly textPrompt: TextPromptState | null;
  /** The panel with the colours of the picture. */
  readonly colorHud: boolean;
  readonly sizeSheet: boolean;
  /** The format that the export begins with, while it is asked about. */
  readonly exportSheet: ExportFormat | null;
  /** `0` means Fit to Window; otherwise explicit zoom multiplier (0.25..4). */
  readonly zoom: number;
  /** Asks what becomes of the changes before something else is opened. */
  readonly leaving: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export type HistorySnapshot =
  | { readonly kind: 'image'; readonly photoEdit: PhotoEditState }
  | { readonly kind: 'pdf'; readonly pdf: PdfDocumentModel; readonly pageIndex: number };

export const DEFAULT_SIGNATURE: SavedSignature = {
  id: 'sig-default',
  label: 'Handwritten',
  strokes: [
    [
      { x: 0.08, y: 0.68 },
      { x: 0.18, y: 0.28 },
      { x: 0.24, y: 0.72 },
      { x: 0.34, y: 0.44 },
      { x: 0.42, y: 0.68 },
      { x: 0.56, y: 0.34 },
      { x: 0.64, y: 0.64 },
      { x: 0.78, y: 0.52 },
      { x: 0.92, y: 0.56 },
    ],
    [
      { x: 0.14, y: 0.82 },
      { x: 0.48, y: 0.78 },
      { x: 0.84, y: 0.76 },
    ],
  ],
};

export const FULL_CROP: CropRect = { x: 0.08, y: 0.08, width: 0.84, height: 0.84 };
export const ZOOMS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;

export const INITIAL_VIEWER_STATE: ViewerState = {
  tab: 1,
  tabs: [{ id: 1, name: '' }],
  activeId: null,
  name: 'Viewer',
  kind: 'other',
  size: 0,
  folder: '',
  siblings: [],
  loading: false,
  error: null,
  locked: null,
  password: null,
  notice: null,
  dirty: false,
  revision: 0,
  bitmap: null,
  about: NOTHING,
  photoEdit: DEFAULT_PHOTO_EDIT,
  histogram: null,
  comparing: false,
  original: false,
  splitPos: 0.5,
  cropping: false,
  cropDraft: FULL_CROP,
  cropShape: null,
  clip: null,
  videoBytes: null,
  moviePath: null,
  videoSize: null,
  playing: false,
  time: 0,
  duration: 0,
  muted: false,
  volume: 0.85,
  loop: true,
  rate: 1,
  pdf: null,
  pageIndex: 0,
  pdfSearchOpen: false,
  pdfSearchQuery: '',
  pdfMatches: [],
  pdfMatchIndex: 0,
  textContent: null,
  letters: null,
  words: null,
  textMark: 'highlight',
  markColor: MARK_COLORS[0][0],
  marking: false,
  sidebar: true,
  sidebarMode: 'thumbnails',
  contactSheet: false,
  inspector: false,
  inspectorTab: 'filters',
  markupOpen: false,
  markupStyle: DEFAULT_MARKUP_STYLE,
  selectedMarkupId: null,
  pick: null,
  signatures: [DEFAULT_SIGNATURE],
  activeSignatureId: DEFAULT_SIGNATURE.id,
  signaturePadOpen: false,
  textPrompt: null,
  colorHud: false,
  sizeSheet: false,
  exportSheet: null,
  zoom: 0,
  leaving: false,
  canUndo: false,
  canRedo: false,
};

let uid = 0;
export const nextMarkupId = (prefix = 'mk'): string =>
  `${prefix}-${Date.now().toString(36)}-${++uid}`;

/** The words right before a place, so few that the place itself is seen in a narrow column. */
const beginning = (text: string): string => {
  if (text.length <= 14) return text;
  const word = text.indexOf(' ', text.length - 14);
  return `…${text.slice(word < 0 ? -14 : word + 1)}`;
};

/** Finds words on all pages, and where on its line each of them is. */
export async function findInPdf(
  pdf: PdfDocumentModel | null,
  query: string,
): Promise<readonly PdfSearchMatch[]> {
  const needle = query.trim().toLowerCase();
  if (!pdf || !needle) return [];
  const hits: PdfSearchMatch[] = [];
  for (const [pageIndex, page] of pdf.pages.entries()) {
    for (const span of await wordsOn(page)) {
      const line = span.text.toLowerCase();
      for (let at = line.indexOf(needle); at >= 0; at = line.indexOf(needle, at + needle.length)) {
        hits.push({
          pageIndex,
          span: cutSpan(span, at, at + needle.length),
          before: beginning(span.text.slice(0, at)),
          after: span.text.slice(at + needle.length, at + needle.length + 80),
        });
      }
    }
  }
  return hits;
}

export function rotatePageIn(
  pdf: PdfDocumentModel,
  index: number,
  delta: -90 | 90,
): PdfDocumentModel {
  return {
    ...pdf,
    pages: pdf.pages.map((p, i) =>
      i === index
        ? {
            ...p,
            rotation: normalizeRotation(p.rotation + delta),
            markup: mapMarkup(p.markup, turned(delta)),
          }
        : p,
    ),
  };
}

export function movePageIn(
  pdf: PdfDocumentModel,
  index: number,
  delta: number,
): { readonly pdf: PdfDocumentModel; readonly pageIndex: number } | null {
  const target = index + delta;
  if (target < 0 || target >= pdf.pages.length) return null;
  const pages = [...pdf.pages];
  const [moved] = pages.splice(index, 1);
  if (!moved) return null;
  pages.splice(target, 0, moved);
  return { pdf: { ...pdf, pages }, pageIndex: target };
}

export function insertBlankPageIn(
  pdf: PdfDocumentModel,
  afterIndex: number,
): { readonly pdf: PdfDocumentModel; readonly pageIndex: number } {
  const ref = pdf.pages[afterIndex] ?? pdf.pages[0];
  const pages = [...pdf.pages];
  pages.splice(
    afterIndex + 1,
    0,
    createBlankPdfPage(nextMarkupId('page'), ref?.width ?? 612, ref?.height ?? 792),
  );
  return { pdf: { ...pdf, pages }, pageIndex: afterIndex + 1 };
}

export function duplicatePageIn(
  pdf: PdfDocumentModel,
  index: number,
): { readonly pdf: PdfDocumentModel; readonly pageIndex: number } | null {
  const source = pdf.pages[index];
  if (!source) return null;
  const pages = [...pdf.pages];
  pages.splice(index + 1, 0, { ...source, id: nextMarkupId('page'), markup: [...source.markup] });
  return { pdf: { ...pdf, pages }, pageIndex: index + 1 };
}

export async function decodeMediaIntoPatch(
  entry: MediaEntry,
  bytes: Uint8Array,
  currentTab: InspectorTab,
  password?: string,
): Promise<Partial<ViewerState>> {
  const base = {
    loading: false,
    size: bytes.byteLength,
    bitmap: null,
    about: NOTHING,
    clip: null,
    videoBytes: null,
    moviePath: null,
    videoSize: null,
    pdf: null,
    textContent: null,
    playing: false,
  };
  if (entry.kind === 'image') {
    const bitmap = await decodeImageBytes(bytes, entry.name);
    return {
      ...base,
      bitmap,
      about: { shot: shotOf(bytes), keywords: keywordsOf(bytes) },
      photoEdit: DEFAULT_PHOTO_EDIT,
      histogram: null,
      inspectorTab: currentTab === 'info' ? 'info' : 'filters',
    };
  }
  if (entry.kind === 'video') {
    const clip = parseClip(bytes);
    return {
      ...base,
      photoEdit: DEFAULT_PHOTO_EDIT,
      clip,
      videoBytes: clip ? null : bytes,
      duration: clip?.duration ?? 0,
      time: 0,
      playing: true,
      inspectorTab: 'filters',
    };
  }
  if (entry.kind === 'pdf') {
    const { pdf, password: kept } = await openPdf(bytes, password);
    return { ...base, pdf, password: kept, pageIndex: 0, inspectorTab: 'info' };
  }
  return { ...base, textContent: new TextDecoder().decode(bytes), inspectorTab: 'info' };
}

export function snapshotFor(state: ViewerState): HistorySnapshot | null {
  if (state.kind === 'image') return { kind: 'image', photoEdit: state.photoEdit };
  if (state.kind === 'pdf' && state.pdf) {
    return { kind: 'pdf', pdf: state.pdf, pageIndex: state.pageIndex };
  }
  return null;
}

export function restoreSnapshotPatch(
  target: HistorySnapshot,
  state: ViewerState,
): Partial<ViewerState> | null {
  if (target.kind === 'image' && state.kind === 'image') {
    return {
      photoEdit: target.photoEdit,
      dirty: isPhotoEdited(target.photoEdit),
      selectedMarkupId: null,
      pick: null,
    };
  }
  if (target.kind === 'pdf' && state.kind === 'pdf' && state.pdf) {
    return {
      pdf: target.pdf,
      pageIndex: Math.min(target.pageIndex, Math.max(0, target.pdf.pages.length - 1)),
      dirty: true,
      selectedMarkupId: null,
    };
  }
  return null;
}

export function openingPatch(
  entry: MediaEntry,
  siblings: readonly MediaEntry[],
  folder: string,
): Partial<ViewerState> {
  return {
    activeId: entry.id,
    name: entry.name,
    kind: entry.kind,
    size: entry.size ?? 0,
    modified: entry.modified,
    folder,
    siblings: siblings.length > 0 ? siblings : [entry],
    loading: true,
    error: null,
    dirty: false,
    comparing: false,
    cropping: false,
    contactSheet: false,
    selectedMarkupId: null,
    pick: null,
    textPrompt: null,
    pdfSearchOpen: false,
    pdfSearchQuery: '',
    pdfMatches: [],
    letters: null,
    words: null,
    marking: false,
    bitmap: null,
    videoBytes: null,
    moviePath: null,
    videoSize: null,
    clip: null,
    playing: false,
    duration: 0,
    time: 0,
    pdf: null,
    locked: null,
    password: null,
    exportSheet: null,
    zoom: 0,
  };
}
