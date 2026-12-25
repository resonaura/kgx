/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import { mediaKindOf, mimeOf, type MediaBridge, type MediaEntry } from '../media/types.js';
import { decodeImageBytes } from './decode.js';
import { normalizeRotation, type PdfDocumentModel } from './pdf/types.js';
import { computeAutoEnhance, DEFAULT_PHOTO_EDIT, isPhotoEdited, presetById } from './presets.js';
import {
  compileViewerOutput,
  computePdfMatches,
  decodeMediaIntoPatch,
  duplicatePageIn,
  INITIAL_VIEWER_STATE,
  insertBlankPageIn,
  movePageIn,
  nextMarkupId,
  restoreSnapshotPatch,
  rotatePageIn,
  snapshotFor,
  ZOOMS,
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
  SavedSignature,
} from './types.js';

export {
  nextMarkupId,
  type PdfSearchMatch,
  type TextPromptState,
  type ViewerState,
} from './session-state.js';

const MAX_HISTORY = 40;

/** Owns all document, editing, history, playback, and PDF state for Viewer. */
export class ViewerSession {
  readonly view = createValue<ViewerState>(INITIAL_VIEWER_STATE);
  private past: HistorySnapshot[] = [];
  private future: HistorySnapshot[] = [];
  private loadToken = 0;
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly importedBytes = new Map<string, Uint8Array>();

  constructor(private bridge: MediaBridge) {}

  setBridge(bridge: MediaBridge): void {
    this.bridge = bridge;
  }

  get currentBridge(): MediaBridge {
    return this.bridge;
  }

  state(): ViewerState {
    return this.view.state();
  }

  set(patch: Partial<ViewerState>): void {
    this.view.set((prev) => ({ ...prev, ...patch }));
  }

  notify(message: string): void {
    clearTimeout(this.noticeTimer);
    this.set({ notice: message });
    this.noticeTimer = setTimeout(() => this.set({ notice: null }), 2600);
  }

  private resetHistory(): void {
    this.past = [];
    this.future = [];
    this.set({ canUndo: false, canRedo: false });
  }

  private pushHistory(): void {
    const snap = snapshotFor(this.state());
    if (!snap) return;
    this.past = [...this.past.slice(-(MAX_HISTORY - 1)), snap];
    this.future = [];
    this.set({ canUndo: this.past.length > 0, canRedo: false });
  }

  private travel(from: HistorySnapshot[], to: HistorySnapshot[]): void {
    const target = from.pop();
    if (!target) return;
    const s = this.state();
    const cur = snapshotFor(s);
    const patch = restoreSnapshotPatch(target, s);
    if (!patch) return;
    if (cur) to.push(cur);
    this.set({ ...patch, canUndo: this.past.length > 0, canRedo: this.future.length > 0 });
  }

  undo(): void {
    this.travel(this.past, this.future);
  }

  redo(): void {
    this.travel(this.future, this.past);
  }

  async ensureOpened(): Promise<void> {
    if (this.state().activeId !== null || this.state().loading) return;
    for (const folder of this.bridge.folders?.() ?? []) {
      const items = (await this.bridge.list?.(folder.id)) ?? [];
      if (items.length > 0) {
        await this.openEntry(items[0]!, items, folder.id);
        return;
      }
    }
    const items = (await this.bridge.list?.()) ?? [];
    if (items.length > 0) await this.openEntry(items[0]!, items);
  }

  async openFolder(folderId: string): Promise<void> {
    const items = (await this.bridge.list?.(folderId)) ?? [];
    if (items.length > 0) await this.openEntry(items[0]!, items, folderId);
    else this.set({ folder: folderId, siblings: [] });
  }

  async openById(id: string, siblings?: readonly MediaEntry[]): Promise<void> {
    const found = siblings?.find((item) => item.id === id);
    const name = found?.name ?? id.slice(id.lastIndexOf('/') + 1) ?? 'Document';
    const entry: MediaEntry = found ?? { id, name, kind: mediaKindOf(name) };
    const folder = entry.folder ?? (id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '');
    const list =
      siblings && siblings.length > 0
        ? siblings
        : ((await this.bridge.list?.(folder || undefined)) ?? [entry]);
    await this.openEntry(entry, list, folder);
  }

  async openEntry(
    entry: MediaEntry,
    siblings: readonly MediaEntry[] = this.state().siblings,
    folder = entry.folder ?? this.state().folder,
  ): Promise<void> {
    const token = ++this.loadToken;
    this.resetHistory();
    this.set({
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
      textPrompt: null,
      pdfSearchOpen: false,
      pdfSearchQuery: '',
      pdfMatches: [],
      zoom: 0,
    });
    try {
      const bytes = this.importedBytes.get(entry.id) ?? (await this.bridge.read(entry.id));
      if (token !== this.loadToken) return;
      const patch = await decodeMediaIntoPatch(entry, bytes, this.state().inspectorTab);
      if (token !== this.loadToken) return;
      this.set(patch);
    } catch (error) {
      if (token !== this.loadToken) return;
      this.set({ loading: false, error: error instanceof Error ? error.message : String(error) });
    }
  }

  async importLocalFiles(): Promise<void> {
    const picked = await this.bridge.importLocal?.();
    if (!picked || picked.length === 0) return;
    const added: MediaEntry[] = picked.map((file) => {
      const id = `local/${Date.now().toString(36)}-${file.name}`;
      this.importedBytes.set(id, file.bytes);
      return {
        id,
        name: file.name,
        kind: mediaKindOf(file.name),
        size: file.bytes.byteLength,
        modified: Date.now(),
      };
    });
    await this.openEntry(added[0]!, [...added, ...this.state().siblings]);
    this.notify(`Opened ${added.length === 1 ? added[0]!.name : `${added.length} files`}`);
  }

  stepSibling(delta: -1 | 1): void {
    const { siblings, activeId } = this.state();
    if (siblings.length <= 1 || !activeId) return;
    const idx = siblings.findIndex((item) => item.id === activeId);
    const next = siblings[(idx + delta + siblings.length) % siblings.length];
    if (next) void this.openEntry(next, siblings);
  }

  updatePhotoEdit(change: (prev: PhotoEditState) => PhotoEditState, recordHistory = true): void {
    if (recordHistory) this.pushHistory();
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

  setAdjustment(key: keyof ColorAdjustments, value: number, record = false): void {
    this.updatePhotoEdit(
      (prev) => ({ ...prev, adjustments: { ...prev.adjustments, [key]: value } }),
      record,
    );
  }

  setGrain(patch: Partial<GrainConfig>, record = false): void {
    this.updatePhotoEdit((prev) => ({ ...prev, grain: { ...prev.grain, ...patch } }), record);
  }

  autoEnhance(): void {
    const { bitmap } = this.state();
    if (!bitmap) return;
    const boost = computeAutoEnhance(bitmap.pixels);
    this.updatePhotoEdit((prev) => ({ ...prev, adjustments: { ...prev.adjustments, ...boost } }));
    this.notify('Auto Enhance applied');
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
      },
    }));
  }

  flip(axis: 'h' | 'v'): void {
    this.updatePhotoEdit((prev) => ({
      ...prev,
      transform:
        axis === 'h'
          ? { ...prev.transform, flipH: !prev.transform.flipH }
          : { ...prev.transform, flipV: !prev.transform.flipV },
    }));
  }

  applyCrop(): void {
    const { cropDraft } = this.state();
    this.updatePhotoEdit((prev) => ({
      ...prev,
      transform: { ...prev.transform, crop: cropDraft },
    }));
    this.set({ cropping: false });
    this.notify('Crop applied');
  }

  revertOriginal(): void {
    const s = this.state();
    if (s.kind === 'image') {
      this.pushHistory();
      this.set({ photoEdit: DEFAULT_PHOTO_EDIT, dirty: false, comparing: false, cropping: false });
      this.notify('Reverted to original');
    } else if (s.activeId) {
      void this.openById(s.activeId, s.siblings);
      this.notify('Reloaded original document');
    }
  }

  activeMarkup(): readonly MarkupItem[] {
    const s = this.state();
    return s.kind === 'pdf' && s.pdf
      ? (s.pdf.pages[s.pageIndex]?.markup ?? [])
      : s.photoEdit.markup;
  }

  private setActiveMarkup(updater: (items: readonly MarkupItem[]) => readonly MarkupItem[]): void {
    const s = this.state();
    if (s.kind === 'pdf' && s.pdf) {
      this.pushHistory();
      const pages = s.pdf.pages.map((p, idx) =>
        idx === s.pageIndex ? { ...p, markup: updater(p.markup) } : p,
      );
      this.set({ pdf: { ...s.pdf, pages }, dirty: true });
    } else if (s.kind === 'image') {
      this.updatePhotoEdit((prev) => ({ ...prev, markup: updater(prev.markup) }));
    }
  }

  addMarkup(item: MarkupItem): void {
    this.setActiveMarkup((items) => [...items, item]);
    this.set({ selectedMarkupId: item.id });
  }

  replaceMarkup(id: string, next: MarkupItem): void {
    this.setActiveMarkup((items) => items.map((item) => (item.id === id ? next : item)));
  }

  deleteMarkup(id: string): void {
    this.setActiveMarkup((items) => items.filter((item) => item.id !== id));
    if (this.state().selectedMarkupId === id) this.set({ selectedMarkupId: null });
  }

  setMarkupStyle(patch: Partial<MarkupStyle>): void {
    this.set({ markupStyle: { ...this.state().markupStyle, ...patch } });
  }

  addSignature(strokes: readonly (readonly MarkupPoint[])[], label = 'Signature'): void {
    const sig: SavedSignature = { id: nextMarkupId('sig'), label, strokes };
    this.set({
      signatures: [sig, ...this.state().signatures],
      activeSignatureId: sig.id,
      signaturePadOpen: false,
      markupOpen: true,
      markupStyle: { ...this.state().markupStyle, tool: 'signature' },
    });
    this.notify('Signature saved — click anywhere on the document to place it');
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

  movePdfPage(index: number, delta: -1 | 1): void {
    const pdf = this.state().pdf;
    const moved = pdf ? movePageIn(pdf, index, delta) : null;
    if (!moved) return;
    this.pushHistory();
    this.set({ ...moved, dirty: true });
  }

  insertBlankPage(afterIndex = this.state().pageIndex): void {
    const pdf = this.state().pdf;
    if (!pdf) return;
    this.pushHistory();
    this.set({ ...insertBlankPageIn(pdf, afterIndex), dirty: true });
    this.notify('Blank page inserted');
  }

  duplicatePdfPage(index = this.state().pageIndex): void {
    const pdf = this.state().pdf;
    const dup = pdf ? duplicatePageIn(pdf, index) : null;
    if (!dup) return;
    this.pushHistory();
    this.set({ ...dup, dirty: true });
    this.notify('Page duplicated');
  }

  deletePdfPage(index = this.state().pageIndex): void {
    const pdf = this.state().pdf;
    if (!pdf || pdf.pages.length <= 1) return this.notify('A PDF must keep at least one page');
    this.pushHistory();
    const pages = pdf.pages.filter((_, i) => i !== index);
    this.set({ pdf: { ...pdf, pages }, pageIndex: Math.min(index, pages.length - 1), dirty: true });
    this.notify('Page removed');
  }

  updatePdfInfo(patch: Partial<Pick<PdfDocumentModel, 'title' | 'author' | 'subject'>>): void {
    const pdf = this.state().pdf;
    if (!pdf) return;
    this.pushHistory();
    this.set({ pdf: { ...pdf, ...patch }, dirty: true });
  }

  setPdfSearch(query: string): void {
    const matches = computePdfMatches(this.state().pdf, query);
    const first = matches[0];
    this.set({
      pdfSearchQuery: query,
      pdfMatches: matches,
      pdfMatchIndex: 0,
      ...(first ? { pageIndex: first.pageIndex } : {}),
    });
  }

  stepPdfMatch(delta: -1 | 1): void {
    const { pdfMatches, pdfMatchIndex } = this.state();
    if (pdfMatches.length === 0) return;
    const next = (pdfMatchIndex + delta + pdfMatches.length) % pdfMatches.length;
    const hit = pdfMatches[next];
    this.set({ pdfMatchIndex: next, ...(hit ? { pageIndex: hit.pageIndex } : {}) });
  }

  stepZoom(delta: -1 | 0 | 1 | 'fit'): void {
    if (delta === 'fit') return this.set({ zoom: 0 });
    if (delta === 0) return this.set({ zoom: 1 });
    const now = this.state().zoom === 0 ? 1 : this.state().zoom;
    const next =
      delta > 0
        ? (ZOOMS.find((z) => z > now + 0.01) ?? ZOOMS[ZOOMS.length - 1]!)
        : (ZOOMS.findLast((z) => z < now - 0.01) ?? ZOOMS[0]!);
    this.set({ zoom: next });
  }

  compileOutput(): {
    readonly bytes: Uint8Array;
    readonly name: string;
    readonly mime: string;
  } | null {
    return compileViewerOutput(this.state());
  }

  async save(): Promise<void> {
    const s = this.state();
    const built = this.compileOutput();
    if (!built || !s.activeId) return;
    if (this.importedBytes.has(s.activeId)) {
      this.importedBytes.set(s.activeId, built.bytes);
      await this.bridge.exportLocal?.(built.name, built.bytes, built.mime);
      this.set({ dirty: false, size: built.bytes.byteLength, revision: s.revision + 1 });
      this.notify(`Exported ${built.name}`);
      return;
    }
    if (!this.bridge.write) {
      await this.exportDocument();
      return;
    }
    await this.bridge.write(s.activeId, built.bytes);
    if (s.kind === 'image') {
      const bitmap = await decodeImageBytes(built.bytes, built.name);
      this.resetHistory();
      this.set({
        bitmap,
        photoEdit: DEFAULT_PHOTO_EDIT,
        dirty: false,
        size: built.bytes.byteLength,
        modified: Date.now(),
        revision: s.revision + 1,
      });
    } else {
      this.set({
        dirty: false,
        size: built.bytes.byteLength,
        modified: Date.now(),
        revision: s.revision + 1,
      });
    }
    this.notify(`Saved ${s.name}`);
  }

  async exportDocument(): Promise<void> {
    const s = this.state();
    const built = this.compileOutput();
    if (built) {
      await this.bridge.exportLocal?.(built.name, built.bytes, built.mime);
      this.notify(`Exported ${built.name}`);
      return;
    }
    if (s.activeId) {
      const bytes = this.importedBytes.get(s.activeId) ?? (await this.bridge.read(s.activeId));
      await this.bridge.exportLocal?.(s.name, bytes, mimeOf(s.name));
      this.notify(`Exported ${s.name}`);
    }
  }
}
