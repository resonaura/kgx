/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { phrase } from '../../../locale/phrase.js';
import { ViewerEdits } from '../edits.js';
import { bakePhoto } from '../image-ops.js';
import { croppedFrom, mapMarkup } from '../markup/map.js';
import { DEFAULT_PHOTO_EDIT } from '../presets.js';
import type { CropRect, MarkupPoint, PixelMask } from '../types.js';
import { snapToEdges } from './edges.js';
import { floodMask, inverted, isMaskEmpty, joined, maskOf } from './mask.js';
import { frameOf, outlineOf } from './outline.js';
import { placeInSource, placeOnPicture } from './place.js';

const WHOLE: readonly MarkupPoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

/** Chooses a part of a photo and does something to it alone. */
export class ViewerPicks extends ViewerEdits {
  /** What was chosen before the pull that goes on now. */
  private before: PixelMask | null = null;

  /** `loose` is a choice that is still pulled at: it is shown in colour. */
  setPick(mask: PixelMask | null, loose = false): void {
    if (!mask || isMaskEmpty(mask)) {
      this.set({ pick: null });
      return;
    }
    this.set({ pick: { mask, outline: loose ? [] : outlineOf(mask), loose } });
  }

  /** `line` is closed, 0..1 on the picture as it is seen. */
  pickLine(line: readonly MarkupPoint[], more: boolean, toEdges = false): void {
    const { bitmap, photoEdit, pick } = this.state();
    if (!bitmap) return;
    const own = line.map(placeInSource(bitmap, photoEdit.transform));
    const mask = maskOf(toEdges ? snapToEdges(own, bitmap) : own, bitmap.width, bitmap.height);
    this.setPick(more ? joined(pick?.mask ?? null, mask) : mask);
  }

  /** Takes what is like the place that was pointed at, and more of it the larger `reach` is. */
  pickAlike(at: MarkupPoint, reach: number, more: boolean): void {
    const { bitmap, photoEdit, pick } = this.state();
    if (!bitmap) return;
    if (!pick?.loose) this.before = more ? (pick?.mask ?? null) : null;
    const mask = floodMask(bitmap, placeInSource(bitmap, photoEdit.transform)(at), reach);
    this.setPick(joined(this.before, mask), true);
  }

  settlePick(): void {
    this.before = null;
    this.setPick(this.state().pick?.mask ?? null);
  }

  pickAll(): void {
    this.pickLine(WHOLE, false);
  }

  invertPick(): void {
    const { pick } = this.state();
    if (pick) this.setPick(inverted(pick.mask));
  }

  /** Lets the ground through where the photo is chosen. */
  erasePick(): void {
    const { pick } = this.state();
    if (!pick) return;
    this.updatePhotoEdit((prev) => ({ ...prev, erased: joined(prev.erased, pick.mask) }));
    this.set({ pick: null });
  }

  /** The frame around what is chosen, on the picture as it is seen. */
  private pickFrame(): CropRect | null {
    const { bitmap, photoEdit, pick } = this.state();
    const frame = pick && frameOf(pick.mask);
    if (!bitmap || !frame) return null;
    const place = placeOnPicture(bitmap, photoEdit.transform);
    const corners = WHOLE.map(({ x, y }) =>
      place({ x: frame.x + x * frame.width, y: frame.y + y * frame.height }),
    );
    const inside = (value: number): number => Math.max(0, Math.min(1, value));
    const xs = corners.map(({ x }) => inside(x));
    const ys = corners.map(({ y }) => inside(y));
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  }

  cropToPick(): void {
    const frame = this.pickFrame();
    if (!frame || frame.width < 0.002 || frame.height < 0.002) return;
    this.updatePhotoEdit((prev) => {
      const was = prev.transform.crop ?? { x: 0, y: 0, width: 1, height: 1 };
      const crop = {
        x: was.x + frame.x * was.width,
        y: was.y + frame.y * was.height,
        width: frame.width * was.width,
        height: frame.height * was.height,
      };
      return {
        ...prev,
        transform: { ...prev.transform, crop },
        markup: mapMarkup(prev.markup, croppedFrom(prev.transform.crop, crop)),
      };
    });
    this.set({ pick: null });
    this.notify(phrase('Crop applied'));
  }

  /** Puts the chosen part, or all of the photo, where other programs can take it. */
  async copyPick(): Promise<void> {
    const { bitmap, photoEdit, pick } = this.state();
    if (!bitmap || typeof ClipboardItem === 'undefined') return;
    const crop = this.pickFrame();
    const erased = pick ? joined(photoEdit.erased, inverted(pick.mask)) : photoEdit.erased;
    const was = photoEdit.transform.crop ?? { x: 0, y: 0, width: 1, height: 1 };
    const { canvas } = bakePhoto(bitmap, {
      ...photoEdit,
      erased,
      size: DEFAULT_PHOTO_EDIT.size,
      markup: pick ? [] : photoEdit.markup,
      transform: {
        ...photoEdit.transform,
        crop: crop
          ? {
              x: was.x + crop.x * was.width,
              y: was.y + crop.y * was.height,
              width: crop.width * was.width,
              height: crop.height * was.height,
            }
          : photoEdit.transform.crop,
      },
    });
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((made) => (made ? resolve(made) : reject(new Error('No picture'))));
      });
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      this.notify(phrase('Copied'));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.notify(phrase('Not copied: {reason}', { reason }));
    }
  }

  /** Writes the chosen signature around a place. `aspect` is that of the page. */
  stampSignature(at: MarkupPoint, aspect: number): void {
    const { signatures, activeSignatureId } = this.state();
    const chosen = signatures.find(({ id }) => id === activeSignatureId) ?? signatures[0];
    if (!chosen) {
      this.set({ signaturePadOpen: true });
      return;
    }
    const width = 0.26;
    const height = Math.min(0.4, (width * aspect) / (chosen.aspect ?? 2.4));
    const inside = (value: number, size: number): number =>
      Math.max(0.01, Math.min(0.99 - size, value - size / 2));
    this.addMarkup({
      id: this.nextId('sig'),
      kind: 'signature',
      x: inside(at.x, width),
      y: inside(at.y, height),
      width,
      height,
      strokes: chosen.strokes,
      ...(chosen.filled ? { filled: true } : {}),
      // Signed with ink, whatever is drawn with; another colour can be given to it after that.
      color: '#141720',
      strokeWidth: 2.2,
      opacity: 1,
    });
    this.setMarkupStyle({ tool: 'select' });
  }
}
