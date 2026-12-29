/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import { croppedFrom, flipped, mapMarkup, turned, turnedRect } from './markup/map.js';
import { restyled } from './markup/style.js';
import { normalizeRotation, type PdfDocumentModel, type PdfPageModel } from './pdf/types.js';
import { fillField, type FormField } from './pdf/forms.js';
import { autoLevelsOf } from './grade/tones.js';
import { computeAutoEnhance, DEFAULT_PHOTO_EDIT, isPhotoEdited, presetById } from './presets.js';
import {
  duplicatePageIn,
  findInPdf,
  FULL_CROP,
  INITIAL_VIEWER_STATE,
  insertBlankPageIn,
  movePageIn,
  nextMarkupId,
  restoreSnapshotPatch,
  rotatePageIn,
  snapshotFor,
  type HistorySnapshot,
  type ViewerState,
} from './session-state.js';
import type {
  ColorAdjustments,
  FilterPresetId,
  GrainConfig,
  MarkupItem,
  MarkupPoint,
  MarkupStyle,
  PhotoEditState,
  ResultSize,
  SavedSignature,
} from './types.js';
import { phrase, type Phrase } from '../../locale/phrase.js';

const MAX_HISTORY = 40;

export interface ViewerHistory {
  readonly past: HistorySnapshot[];
  readonly future: HistorySnapshot[];
}

/** What is done to the document that is open: a photo, or the pages of a PDF. */
export class ViewerEdits {
  readonly view = createValue<ViewerState>(INITIAL_VIEWER_STATE);
  protected past: HistorySnapshot[] = [];
  protected future: HistorySnapshot[] = [];
  /** The change that goes on now, like the pull of a slider. It is undone in one step. */
  private going: string | null = null;
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;

  state(): ViewerState {
    return this.view.state();
  }

  set(patch: Partial<ViewerState>): void {
    this.view.set((prev) => ({ ...prev, ...patch }));
  }

  notify(message: Phrase): void {
    clearTimeout(this.noticeTimer);
    this.set({ notice: message });
    this.noticeTimer = setTimeout(() => this.set({ notice: null }), 2600);
  }

  protected resetHistory(): void {
    this.going = null;
    this.past = [];
    this.future = [];
    this.set({ canUndo: false, canRedo: false });
  }

  protected takeHistory(): ViewerHistory {
    const { past, future } = this;
    this.resetHistory();
    return { past, future };
  }

  protected giveHistory({ past, future }: ViewerHistory): void {
    this.going = null;
    this.past = past;
    this.future = future;
    this.set({ canUndo: past.length > 0, canRedo: future.length > 0 });
  }

  protected pushHistory(going?: string): void {
    if (going !== undefined && going === this.going) return;
    this.going = going ?? null;
    const snap = snapshotFor(this.state());
    if (!snap) return;
    this.past = [...this.past.slice(-(MAX_HISTORY - 1)), snap];
    this.future = [];
    this.set({ canUndo: this.past.length > 0, canRedo: false });
  }

  protected travel(from: HistorySnapshot[], to: HistorySnapshot[]): void {
    this.going = null;
    const target = from.pop();
    if (!target) return;
    const s = this.state();
    const cur = snapshotFor(s);
    const patch = restoreSnapshotPatch(target, s);
    if (!patch) return;
    if (cur) to.push(cur);
    this.set({ ...patch, canUndo: this.past.length > 0, canRedo: this.future.length > 0 });
  }

  /** What goes on now is over: the next change is one of its own. */
  settle(): void {
    this.going = null;
  }

  undo(): void {
    this.travel(this.past, this.future);
  }

  redo(): void {
    this.travel(this.future, this.past);
  }

  updatePhotoEdit(change: (prev: PhotoEditState) => PhotoEditState, going?: string): void {
    this.pushHistory(going);
    const next = change(this.state().photoEdit);
    this.set({ photoEdit: next, dirty: isPhotoEdited(next) });
  }

  selectPreset(preset: FilterPresetId): void {
    const spec = presetById(preset);
    this.updatePhotoEdit((prev) => ({
      ...prev,
      preset,
      presetIntensity: 1,
      grain:
        spec.suggestedGrain !== undefined && prev.grain.amount === 0
          ? { ...prev.grain, amount: spec.suggestedGrain }
          : preset === 'original'
            ? { ...prev.grain, amount: 0 }
            : prev.grain,
    }));
  }

  setAdjustment(key: keyof ColorAdjustments, value: number, last = false): void {
    this.updatePhotoEdit(
      (prev) => ({ ...prev, adjustments: { ...prev.adjustments, [key]: value } }),
      `adjust ${key}`,
    );
    if (last) this.settle();
  }

  setGrain(patch: Partial<GrainConfig>, last = false): void {
    this.updatePhotoEdit((prev) => ({ ...prev, grain: { ...prev.grain, ...patch } }), 'grain');
    if (last) this.settle();
  }

  /** The darkest and the lightest of the picture become black and white. */
  autoLevels(): void {
    const { bitmap } = this.state();
    if (!bitmap) return;
    const levels = autoLevelsOf(bitmap.pixels);
    this.updatePhotoEdit((prev) => ({ ...prev, levels }));
  }

  resetColors(): void {
    const { adjustments, levels, curves, selective } = DEFAULT_PHOTO_EDIT;
    this.updatePhotoEdit((prev) => ({ ...prev, adjustments, levels, curves, selective }));
  }

  resizeTo(size: ResultSize): void {
    this.updatePhotoEdit((prev) => ({ ...prev, size }));
    this.set({ sizeSheet: false });
  }

  autoEnhance(): void {
    const { bitmap } = this.state();
    if (!bitmap) return;
    const boost = computeAutoEnhance(bitmap.pixels);
    this.updatePhotoEdit((prev) => ({ ...prev, adjustments: { ...prev.adjustments, ...boost } }));
    this.notify(phrase('Auto Enhance applied'));
  }

  rotate(deltaDegrees: -90 | 90): void {
    const s = this.state();
    if (s.kind === 'pdf' && s.pdf) {
      this.rotatePdfPage(s.pageIndex, deltaDegrees);
      return;
    }
    this.updatePhotoEdit((prev) => ({
      ...prev,
      transform: {
        ...prev.transform,
        rotation: normalizeRotation(prev.transform.rotation + deltaDegrees),
        crop: prev.transform.crop && turnedRect(prev.transform.crop, deltaDegrees),
      },
      markup: mapMarkup(prev.markup, turned(deltaDegrees)),
    }));
  }

  flip(axis: 'h' | 'v'): void {
    this.updatePhotoEdit((prev) => {
      const { transform } = prev;
      const { crop, rotation } = transform;
      // The picture is mirrored before it is turned.
      const own = rotation === 90 || rotation === 270 ? (axis === 'h' ? 'v' : 'h') : axis;
      return {
        ...prev,
        transform: {
          ...transform,
          ...(own === 'h' ? { flipH: !transform.flipH } : { flipV: !transform.flipV }),
          crop:
            crop &&
            (axis === 'h'
              ? { ...crop, x: 1 - crop.x - crop.width }
              : { ...crop, y: 1 - crop.y - crop.height }),
        },
        markup: mapMarkup(prev.markup, flipped(axis)),
      };
    });
  }

  /** Shows the whole photo with a frame on it, or puts the frame away. */
  crop(open: boolean): void {
    const cropDraft = this.state().photoEdit.transform.crop ?? FULL_CROP;
    this.set({ cropping: open, cropDraft, markupOpen: false, comparing: false });
  }

  applyCrop(): void {
    const { cropDraft } = this.state();
    this.updatePhotoEdit((prev) => ({
      ...prev,
      transform: { ...prev.transform, crop: cropDraft },
      markup: mapMarkup(prev.markup, croppedFrom(prev.transform.crop, cropDraft)),
    }));
    this.set({ cropping: false });
    this.notify(phrase('Crop applied'));
  }

  /** Writes a value into a form on the page that is shown. */
  fillField(field: FormField, value: string): void {
    const { pdf, pageIndex } = this.state();
    const page = pdf?.pages[pageIndex];
    if (!pdf || !page || field.value === value) return;
    this.pushHistory();
    this.set({ pdf: fillField(pdf, page, field, value), dirty: true });
  }

  activeMarkup(): readonly MarkupItem[] {
    const s = this.state();
    return s.kind === 'pdf' && s.pdf
      ? (s.pdf.pages[s.pageIndex]?.markup ?? [])
      : s.photoEdit.markup;
  }

  private setActiveMarkup(
    updater: (items: readonly MarkupItem[]) => readonly MarkupItem[],
    going?: string,
  ): void {
    const s = this.state();
    if (s.kind === 'pdf' && s.pdf) {
      this.pushHistory(going);
      const pages = s.pdf.pages.map((p, idx) =>
        idx === s.pageIndex ? { ...p, markup: updater(p.markup) } : p,
      );
      this.set({ pdf: { ...s.pdf, pages }, dirty: true });
    } else if (s.kind === 'image') {
      this.updatePhotoEdit((prev) => ({ ...prev, markup: updater(prev.markup) }), going);
    }
  }

  addMarkup(item: MarkupItem): void {
    this.setActiveMarkup((items) => [...items, item]);
    this.set({ selectedMarkupId: item.id });
  }

  /** While it is pulled about. `settle` ends it. */
  replaceMarkup(id: string, next: MarkupItem): void {
    this.setActiveMarkup(
      (items) => items.map((item) => (item.id === id ? next : item)),
      `move ${id}`,
    );
  }

  deleteMarkup(id: string): void {
    this.setActiveMarkup((items) => items.filter((item) => item.id !== id));
    if (this.state().selectedMarkupId === id) this.set({ selectedMarkupId: null });
  }

  protected nextId(prefix?: string): string {
    return nextMarkupId(prefix);
  }

  /** How the next mark looks, and the one that is held. */
  setMarkupStyle(patch: Partial<MarkupStyle>): void {
    const { markupStyle, selectedMarkupId } = this.state();
    this.set({ markupStyle: { ...markupStyle, ...patch } });
    const held = this.activeMarkup().find(({ id }) => id === selectedMarkupId);
    const next = held && restyled(held, patch);
    if (held && next && next !== held) this.replaceMarkup(held.id, next);
  }

  addSignature(
    strokes: readonly (readonly MarkupPoint[])[],
    label = 'Signature',
    aspect = 2.4,
    filled = false,
  ): void {
    const sig: SavedSignature = {
      // The ones that were kept have the numbers of other days.
      id: `sig-${Date.now().toString(36)}-${nextMarkupId('')}`,
      label,
      strokes,
      aspect,
      ...(filled ? { filled } : {}),
    };
    this.set({
      signatures: [sig, ...this.state().signatures],
      activeSignatureId: sig.id,
      signaturePadOpen: false,
      markupOpen: true,
      markupStyle: { ...this.state().markupStyle, tool: 'signature' },
    });
    this.keepSignatures();
    this.notify(phrase('Signature saved — click anywhere on the document to place it'));
  }

  /** What was signed with before is there again when the program is opened. */
  protected keepSignatures(): void {}

  /** Marks made with it stay where they are. */
  dropSignature(id: string): void {
    const signatures = this.state().signatures.filter((one) => one.id !== id);
    this.set({ signatures, activeSignatureId: signatures[0]?.id ?? '' });
    this.keepSignatures();
  }

  goPage(index: number): void {
    const pdf = this.state().pdf;
    if (!pdf) return;
    this.set({
      pageIndex: Math.max(0, Math.min(pdf.pages.length - 1, index)),
      selectedMarkupId: null,
      contactSheet: false,
    });
  }

  rotatePdfPage(index: number, delta: -90 | 90): void {
    const pdf = this.state().pdf;
    if (!pdf?.pages[index]) return;
    this.pushHistory();
    this.set({ pdf: rotatePageIn(pdf, index, delta), dirty: true });
  }

  movePdfPage(index: number, delta: number): void {
    const pdf = this.state().pdf;
    const moved = pdf ? movePageIn(pdf, index, delta) : null;
    if (!moved) return;
    this.pushHistory();
    this.set({ ...moved, dirty: true });
  }

  /** Puts pages behind the one that is shown, and shows the first of them. */
  insertPages(added: readonly PdfPageModel[]): void {
    const { pdf, pageIndex } = this.state();
    if (!pdf || added.length === 0) return;
    this.pushHistory();
    const own = added.map((page) => ({ ...page, id: nextMarkupId('page') }));
    const pages = pdf.pages.toSpliced(pageIndex + 1, 0, ...own);
    this.set({ pdf: { ...pdf, pages }, pageIndex: pageIndex + 1, dirty: true });
  }

  insertBlankPage(afterIndex = this.state().pageIndex): void {
    const pdf = this.state().pdf;
    if (!pdf) return;
    this.pushHistory();
    this.set({ ...insertBlankPageIn(pdf, afterIndex), dirty: true });
    this.notify(phrase('Blank page inserted'));
  }

  duplicatePdfPage(index = this.state().pageIndex): void {
    const pdf = this.state().pdf;
    const dup = pdf ? duplicatePageIn(pdf, index) : null;
    if (!dup) return;
    this.pushHistory();
    this.set({ ...dup, dirty: true });
    this.notify(phrase('Page duplicated'));
  }

  deletePdfPage(index = this.state().pageIndex): void {
    const pdf = this.state().pdf;
    if (!pdf || pdf.pages.length <= 1)
      return this.notify(phrase('A PDF must keep at least one page'));
    this.pushHistory();
    const pages = pdf.pages.filter((_, i) => i !== index);
    this.set({ pdf: { ...pdf, pages }, pageIndex: Math.min(index, pages.length - 1), dirty: true });
    this.notify(phrase('Page removed'));
  }

  updatePdfInfo(
    patch: Partial<Pick<PdfDocumentModel, 'title' | 'author' | 'subject' | 'keywords'>>,
  ): void {
    const pdf = this.state().pdf;
    if (!pdf) return;
    this.pushHistory('info');
    this.set({ pdf: { ...pdf, ...patch }, dirty: true });
  }

  setKeywords(keywords: readonly string[]): void {
    if (this.state().pdf) return this.updatePdfInfo({ keywords: keywords.join(', ') });
    this.updatePhotoEdit((edit) => ({ ...edit, keywords }));
  }

  /** From the next time it is saved the document opens for everybody. */
  dropPassword(): void {
    if (this.state().password !== null) this.set({ password: null, dirty: true });
  }

  async setPdfSearch(query: string): Promise<void> {
    this.set({ pdfSearchQuery: query });
    const matches = await findInPdf(this.state().pdf, query);
    if (this.state().pdfSearchQuery !== query) return;
    const { pageIndex } = this.state();
    const next = Math.max(
      0,
      matches.findIndex((match) => match.pageIndex >= pageIndex),
    );
    const hit = matches[next];
    this.set({
      pdfMatches: matches,
      pdfMatchIndex: next,
      ...(hit ? { pageIndex: hit.pageIndex } : {}),
    });
  }

  stepPdfMatch(delta: -1 | 1): void {
    const { pdfMatches, pdfMatchIndex } = this.state();
    if (pdfMatches.length === 0) return;
    this.showPdfMatch((pdfMatchIndex + delta + pdfMatches.length) % pdfMatches.length);
  }

  showPdfMatch(index: number): void {
    const hit = this.state().pdfMatches[index];
    if (hit) this.set({ pdfMatchIndex: index, pageIndex: hit.pageIndex });
  }
}
