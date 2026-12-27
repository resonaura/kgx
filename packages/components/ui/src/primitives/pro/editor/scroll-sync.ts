/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Renderer-neutral block-level bidirectional smooth scroll synchronization engine (ported from
 * ResoMD) verified across BOTH Browser DOM (`HTMLDivElement`) and KazumiGX WASM / Native
 * (`KgxScrollHandle`, where `scrollTop` is a read-only getter and `getBoundingClientRect` is absent).
 */

export interface ScrollableHandle {
  scrollTop?: number;
  readonly clientHeight?: number;
  readonly scrollHeight?: number;
  scrollTo?: (options: {
    top?: number;
    left?: number;
    behavior?: 'auto' | 'smooth' | 'instant';
  }) => void;
  observeContent?: (listener: () => void) => () => void;
}

export interface RectBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SyncBlockEntry {
  readonly startLine: number;
  readonly endLine: number;
  /** Top offset relative to the preview scroll container's content box. */
  readonly top: number;
  readonly height: number;
}

const isMeasured = (value: unknown): value is { getBoundingClientRect(): RectBox } =>
  typeof value === 'object' &&
  value !== null &&
  'getBoundingClientRect' in value &&
  typeof value.getBoundingClientRect === 'function';

const readBox = (value: unknown): RectBox | null =>
  isMeasured(value) ? value.getBoundingClientRect() : null;

const isScrollable = (value: unknown): value is ScrollableHandle =>
  typeof value === 'object' && value !== null && ('scrollTo' in value || 'scrollTop' in value);

const readScrollTop = (el: ScrollableHandle): number =>
  typeof el.scrollTop === 'number' && Number.isFinite(el.scrollTop) ? el.scrollTop : 0;

/**
 * Writes a vertical scroll offset cleanly on BOTH DOM elements and read-only-getter WASM
 * `KgxScrollHandle` objects. Always prefers `scrollTo({ top, behavior: 'auto' })` first so
 * WASM's getter-only `scrollTop` never throws `TypeError`.
 */
export function writeViewportScrollTop(el: ScrollableHandle, top: number): void {
  const clamped = Math.max(0, Number.isFinite(top) ? top : 0);
  if (typeof el.scrollTo === 'function') {
    el.scrollTo({ top: clamped, behavior: 'auto' });
    return;
  }
  try {
    el.scrollTop = clamped;
  } catch {
    // Getter-only scroll handle without `scrollTo`.
  }
}

/**
 * Pure block-level scroll mapping (Editor -> Preview): maps the editor's fractional top-visible
 * line into the corresponding preview block and interpolates proportionally within its height.
 */
export function computePreviewScrollTarget(params: {
  readonly editorScrollTop: number;
  readonly maxEditorScroll: number;
  readonly editorScrollHeight: number;
  readonly lineCount: number;
  readonly maxPreviewScroll: number;
  readonly entries: readonly SyncBlockEntry[];
}): number {
  const {
    editorScrollTop,
    maxEditorScroll,
    editorScrollHeight,
    lineCount,
    maxPreviewScroll,
    entries,
  } = params;
  if (maxPreviewScroll <= 0 || editorScrollTop <= 0) return 0;
  if (maxEditorScroll > 0 && editorScrollTop >= maxEditorScroll - 0.5) return maxPreviewScroll;

  if (entries.length === 0) {
    return maxEditorScroll > 0 ? (editorScrollTop / maxEditorScroll) * maxPreviewScroll : 0;
  }

  const lineHeight = lineCount > 1 && editorScrollHeight > 0 ? editorScrollHeight / lineCount : 22;
  const topLine = editorScrollTop / lineHeight + 1;

  let target = entries[0]!;
  for (const entry of entries) {
    if (entry.startLine <= topLine) target = entry;
    else break;
  }
  const span = target.endLine - target.startLine;
  const progress = span > 0 ? Math.min(1, Math.max(0, (topLine - target.startLine) / span)) : 0;
  return Math.max(0, Math.min(maxPreviewScroll, target.top + progress * target.height));
}

/**
 * Pure reverse block-level scroll mapping (Preview -> Editor): maps preview `scrollTop` back to
 * the exact fractional source line in the editor.
 */
export function computeEditorScrollTarget(params: {
  readonly previewScrollTop: number;
  readonly maxPreviewScroll: number;
  readonly maxEditorScroll: number;
  readonly editorScrollHeight: number;
  readonly lineCount: number;
  readonly entries: readonly SyncBlockEntry[];
}): number {
  const {
    previewScrollTop,
    maxPreviewScroll,
    maxEditorScroll,
    editorScrollHeight,
    lineCount,
    entries,
  } = params;
  if (maxEditorScroll <= 0 || previewScrollTop <= 0) return 0;
  if (maxPreviewScroll > 0 && previewScrollTop >= maxPreviewScroll - 0.5) return maxEditorScroll;

  if (entries.length === 0) {
    return maxPreviewScroll > 0 ? (previewScrollTop / maxPreviewScroll) * maxEditorScroll : 0;
  }

  let target = entries[0]!;
  for (const entry of entries) {
    if (entry.top <= previewScrollTop + 1) target = entry;
    else break;
  }
  const progress =
    target.height > 0
      ? Math.min(1, Math.max(0, (previewScrollTop - target.top) / target.height))
      : 0;
  const targetLine = target.startLine + progress * (target.endLine - target.startLine);
  const lineHeight = lineCount > 1 && editorScrollHeight > 0 ? editorScrollHeight / lineCount : 22;
  return Math.max(0, Math.min(maxEditorScroll, (targetLine - 1) * lineHeight));
}

interface PreviewAnchor {
  readonly startLine: number;
  readonly endLine: number;
  node: unknown;
  layoutHeight: number;
}

/**
 * Bidirectional block-level scroll synchronizer between Markdown source and live Editable Preview.
 * Supports DOM (`getBoundingClientRect` + `scrollTo`) and WASM/Native (`onLayout` heights +
 * `KgxScrollHandle.scrollTo` + `observeContent`) seamlessly.
 */
export class ScrollSyncController {
  private editorEl: ScrollableHandle | null = null;
  private previewEl: ScrollableHandle | null = null;
  private previewContentNode: unknown = null;
  private editorContentHeight = 0;
  private previewContentHeight = 0;
  private previewPaddingTop = 20;
  private blockGap = 4;
  private unsubEditorContent: (() => void) | null = null;
  private unsubPreviewContent: (() => void) | null = null;
  private readonly anchors = new Map<string, PreviewAnchor>();
  private entries: readonly SyncBlockEntry[] = [];
  private lineCount = 1;
  private enabled = true;

  private syncDir: 'editor' | 'preview' | null = null;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  private easeRaf = 0;
  private easeGoal: { readonly get: () => number; readonly set: (v: number) => void } | null = null;
  private easeValue = 0;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stopEase();
  }

  setLineCount(count: number): void {
    this.lineCount = Math.max(1, count);
  }

  setEditorViewport(node: unknown): void {
    this.unsubEditorContent?.();
    this.unsubEditorContent = null;
    this.editorEl = isScrollable(node) ? node : null;
    if (this.editorEl?.observeContent) {
      this.unsubEditorContent = this.editorEl.observeContent(() => this.measure());
    }
  }

  setPreviewViewport(node: unknown): void {
    this.unsubPreviewContent?.();
    this.unsubPreviewContent = null;
    this.previewEl = isScrollable(node) ? node : null;
    if (this.previewEl?.observeContent) {
      this.unsubPreviewContent = this.previewEl.observeContent(() => this.measure());
    }
    this.measure();
  }

  /** Registers the scrolling inner content Box of Preview so DOM & WASM measure offsets cleanly. */
  setPreviewContent(node: unknown): void {
    this.previewContentNode = node;
    this.measure();
  }

  setEditorContentHeight(height: number): void {
    if (height > 0) this.editorContentHeight = height;
  }

  setPreviewContentHeight(height: number): void {
    if (height > 0) this.previewContentHeight = height;
  }

  registerPreviewBlock(id: string, startLine: number, endLine: number, node: unknown): void {
    if (node === null) {
      this.anchors.delete(id);
      return;
    }
    const prev = this.anchors.get(id);
    this.anchors.set(id, {
      startLine,
      endLine,
      node,
      layoutHeight: prev?.layoutHeight ?? 0,
    });
  }

  /** Records laid-out block height from KGX `onLayout` (works natively in WASM without DOM rects). */
  reportBlockLayout(id: string, startLine: number, endLine: number, height: number): void {
    const prev = this.anchors.get(id);
    this.anchors.set(id, {
      startLine,
      endLine,
      node: prev?.node ?? null,
      layoutHeight: Math.max(0, height),
    });
    this.measure();
  }

  private readScrollHeight(el: ScrollableHandle, fallback: number): number {
    const own =
      typeof el.scrollHeight === 'number' && Number.isFinite(el.scrollHeight) ? el.scrollHeight : 0;
    return Math.max(own, fallback);
  }

  private readMaxScroll(el: ScrollableHandle, fallbackContent: number): number {
    const ch =
      typeof el.clientHeight === 'number' && Number.isFinite(el.clientHeight) ? el.clientHeight : 0;
    const sh = this.readScrollHeight(el, fallbackContent);
    return Math.max(0, sh - ch);
  }

  measure(): void {
    const sorted = [...this.anchors.values()].sort((a, b) => a.startLine - b.startLine);
    if (sorted.length === 0) {
      this.entries = [];
      return;
    }

    // Strategy 1: Exact relative bounding rects against previewContentNode (or previewEl on DOM).
    const contentBox = readBox(this.previewContentNode);
    const viewportBox = readBox(this.previewEl);
    const scrollTop = this.previewEl ? readScrollTop(this.previewEl) : 0;
    const measured: { startLine: number; endLine: number; top: number; height: number }[] = [];

    if (contentBox || viewportBox) {
      for (const anchor of sorted) {
        const box = readBox(anchor.node);
        if (!box) continue;
        const top = contentBox ? box.y - contentBox.y : box.y - viewportBox!.y + scrollTop;
        measured.push({
          startLine: anchor.startLine,
          endLine: Math.max(anchor.endLine, anchor.startLine + 1),
          top: Math.max(0, top),
          height: Math.max(1, box.height),
        });
      }
    }

    // Strategy 2 (WASM / Native fallback): cumulative `onLayout` block heights!
    if (measured.length === 0) {
      let cursorY = this.previewPaddingTop;
      for (const anchor of sorted) {
        const h = anchor.layoutHeight > 0 ? anchor.layoutHeight : 28;
        measured.push({
          startLine: anchor.startLine,
          endLine: Math.max(anchor.endLine, anchor.startLine + 1),
          top: cursorY,
          height: h,
        });
        cursorY += h + this.blockGap;
      }
      if (this.previewContentHeight === 0 && cursorY > 0) {
        this.previewContentHeight = cursorY + 72;
      }
    }

    for (let i = 0; i < measured.length; i += 1) {
      const next = measured[i + 1];
      const cur = measured[i]!;
      cur.endLine = next
        ? Math.max(cur.startLine + 1, next.startLine)
        : Math.max(cur.endLine, cur.startLine + 1);
    }
    this.entries = measured;
  }

  /** Returns the current measured block entries (useful for diagnostics & tests). */
  snapshotEntries(): readonly SyncBlockEntry[] {
    return this.entries;
  }

  private lock(dir: 'editor' | 'preview'): void {
    this.syncDir = dir;
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => {
      this.syncDir = null;
      this.syncTimer = null;
    }, 110);
  }

  private stopEase(): void {
    if (this.easeRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.easeRaf);
    }
    this.easeRaf = 0;
    this.easeGoal = null;
  }

  private easeTo(get: () => number, set: (value: number) => void, current: number): void {
    if (typeof requestAnimationFrame !== 'function') {
      set(get());
      return;
    }
    this.easeGoal = { get, set };
    this.easeValue = current;
    if (this.easeRaf) return;
    const schedule = (): void => {
      let finished = false;
      const id = requestAnimationFrame(() => {
        this.easeRaf = 0;
        if (!this.easeGoal) {
          finished = true;
          return;
        }
        const goal = this.easeGoal.get();
        this.easeValue += (goal - this.easeValue) * 0.35;
        if (Math.abs(goal - this.easeValue) < 0.5) {
          this.easeValue = goal;
          const finish = this.easeGoal.set;
          this.easeGoal = null;
          finished = true;
          finish(goal);
          return;
        }
        this.easeGoal.set(this.easeValue);
        schedule();
      });
      if (!finished && this.easeGoal !== null) this.easeRaf = id;
    };
    schedule();
  }

  onEditorScroll(): void {
    if (!this.enabled || this.syncDir === 'preview' || !this.editorEl || !this.previewEl) return;
    this.measure();
    this.lock('editor');
    const editor = this.editorEl;
    const preview = this.previewEl;
    this.easeTo(
      () =>
        computePreviewScrollTarget({
          editorScrollTop: readScrollTop(editor),
          maxEditorScroll: this.readMaxScroll(editor, this.editorContentHeight),
          editorScrollHeight: this.readScrollHeight(editor, this.editorContentHeight),
          lineCount: this.lineCount,
          maxPreviewScroll: this.readMaxScroll(preview, this.previewContentHeight),
          entries: this.entries,
        }),
      (v) => writeViewportScrollTop(preview, v),
      readScrollTop(preview),
    );
  }

  onPreviewScroll(): void {
    if (!this.enabled || this.syncDir === 'editor' || !this.editorEl || !this.previewEl) return;
    this.measure();
    this.lock('preview');
    const editor = this.editorEl;
    const preview = this.previewEl;
    this.easeTo(
      () =>
        computeEditorScrollTarget({
          previewScrollTop: readScrollTop(preview),
          maxPreviewScroll: this.readMaxScroll(preview, this.previewContentHeight),
          maxEditorScroll: this.readMaxScroll(editor, this.editorContentHeight),
          editorScrollHeight: this.readScrollHeight(editor, this.editorContentHeight),
          lineCount: this.lineCount,
          entries: this.entries,
        }),
      (v) => writeViewportScrollTop(editor, v),
      readScrollTop(editor),
    );
  }

  /** Smoothly scrolls the target pane so `line` (1-based) lands near the upper third. */
  scrollPaneToLine(line: number, target: 'editor' | 'preview'): void {
    if (!this.enabled) return;
    if (target === 'preview' && this.previewEl) {
      this.measure();
      const preview = this.previewEl;
      const maxP = this.readMaxScroll(preview, this.previewContentHeight);
      if (maxP <= 0) return;
      const entry =
        this.entries.find((e) => line >= e.startLine && line <= e.endLine) ??
        this.entries.findLast((e) => e.startLine <= line) ??
        this.entries[0];
      const goal = entry
        ? Math.max(0, Math.min(maxP, entry.top - (preview.clientHeight ?? 300) * 0.22))
        : (Math.max(0, line - 1) / Math.max(1, this.lineCount)) * maxP;
      this.lock('editor');
      this.easeTo(
        () => goal,
        (v) => writeViewportScrollTop(preview, v),
        readScrollTop(preview),
      );
    } else if (target === 'editor' && this.editorEl) {
      const editor = this.editorEl;
      const maxE = this.readMaxScroll(editor, this.editorContentHeight);
      if (maxE <= 0) return;
      const sh = this.readScrollHeight(editor, this.editorContentHeight);
      const lineH = this.lineCount > 1 && sh > 0 ? sh / this.lineCount : 22;
      const goal = Math.max(
        0,
        Math.min(maxE, Math.max(0, line - 1) * lineH - (editor.clientHeight ?? 300) * 0.22),
      );
      this.lock('preview');
      this.easeTo(
        () => goal,
        (v) => writeViewportScrollTop(editor, v),
        readScrollTop(editor),
      );
    }
  }

  dispose(): void {
    this.stopEase();
    this.unsubEditorContent?.();
    this.unsubPreviewContent?.();
    this.unsubEditorContent = null;
    this.unsubPreviewContent = null;
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = null;
    this.anchors.clear();
  }
}
