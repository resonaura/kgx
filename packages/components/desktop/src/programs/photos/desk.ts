/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MediaBridge, MediaEntry } from '../media/types.js';
import { shapedCrop } from '../viewer/crop.js';
import { balanceFor } from '../viewer/grade/cast.js';
import { sourceFor } from '../viewer/grade/heal.js';
import { hueOf } from '../viewer/grade/hues.js';
import { autoLevelsOf, PLAIN_CURVES } from '../viewer/grade/tones.js';
import {
  DEFAULT_PHOTO_EDIT,
  isPhotoEdited,
  ViewerSession,
  type ColorAdjustments,
  type PhotoEditState,
  type ViewerState,
} from '../viewer/index.js';
import { INITIAL_VIEWER_STATE } from '../viewer/session-state.js';
import { croppedFrom, mapMarkup } from '../viewer/markup/map.js';
import { computeAutoEnhance } from '../viewer/presets.js';
import { placeInSource } from '../viewer/select/place.js';
import type { CropRect, FilterPresetId, MarkupPoint, SelectiveColor } from '../viewer/types.js';

/** A colour that is chosen by hand starts without a change of its own. */
const REACH = 40;
/** Photos begins with a frame around all of the photo. */
const WHOLE: CropRect = { x: 0, y: 0, width: 1, height: 1 };

/**
 * Where one photo lies to be seen and worked on. It is a viewer whose changes do not go into the
 * file: the photo comes with what was done to it before, and the library writes down what is new.
 */
export class PhotoDesk extends ViewerSession {
  private edit: PhotoEditState | null = null;

  constructor(read: MediaBridge['read']) {
    super({ read });
    this.set({ sidebar: false, inspector: false });
  }

  useMovies(media: MediaBridge | undefined, path: (id: string) => string | undefined): void {
    if (media?.openMovie)
      this.setBridge({ ...this.currentBridge, openMovie: media.openMovie, moviePath: path });
  }

  /** Leave no original, history or decoded media on the desk behind the library grid. */
  release(): void {
    this.loadToken += 1;
    this.original = null;
    this.edit = null;
    this.resetHistory();
    const source = this.state().bitmap?.whole?.source;
    if (source && 'close' in source && typeof source.close === 'function') source.close();
    this.set({ ...INITIAL_VIEWER_STATE, sidebar: false, inspector: false });
  }

  /** Lays another photo on it. Nothing is asked: what was not kept was given up. */
  async lay(entry: MediaEntry, edit: PhotoEditState | null): Promise<void> {
    this.edit = edit;
    this.set({ dirty: false, cropping: false, markupOpen: false, comparing: false });
    if (this.state().activeId === entry.id) this.put(edit);
    else await this.load(entry, [entry], entry.folder ?? '');
  }

  protected override first(): Partial<ViewerState> {
    return { photoEdit: this.edit ?? DEFAULT_PHOTO_EDIT };
  }

  /** As it was, or as another photo is. */
  put(edit: PhotoEditState | null): void {
    this.edit = edit;
    this.resetHistory();
    this.set({ photoEdit: edit ?? DEFAULT_PHOTO_EDIT, dirty: false });
  }

  /** Everything that was done goes, and can still be taken back. */
  revert(): void {
    this.updatePhotoEdit(() => DEFAULT_PHOTO_EDIT);
    this.set({ cropDraft: WHOLE, cropShape: null, selectedMarkupId: null });
  }

  /** The colours and the light of another photo. What lies on this one stays where it is. */
  paste(copied: PhotoEditState): void {
    this.updatePhotoEdit(({ transform, markup, erased, size, retouch }) => ({
      ...copied,
      transform,
      markup,
      erased,
      size,
      retouch,
    }));
  }

  adjust(patch: Partial<ColorAdjustments>): void {
    this.updatePhotoEdit((prev) => ({ ...prev, adjustments: { ...prev.adjustments, ...patch } }));
  }

  /** A filter alone. The ones of Viewer bring grain with them. */
  filter(preset: FilterPresetId): void {
    if (preset === this.state().photoEdit.preset) return;
    this.updatePhotoEdit((prev) => ({ ...prev, preset, presetIntensity: 1 }));
  }

  autoLight(): void {
    const { exposure, contrast, shadows, highlights } = this.guess();
    this.adjust({ exposure, contrast, shadows, highlights });
  }

  autoColor(): void {
    const { vibrance } = this.guess();
    this.adjust({ vibrance, cast: 40 });
  }

  /** The ends of the curve go to where the picture begins and ends. */
  autoCurves(): void {
    const { bitmap } = this.state();
    if (!bitmap) return;
    const { black, white } = autoLevelsOf(bitmap.pixels);
    const all = [
      { x: black / 255, y: 0 },
      { x: white / 255, y: 1 },
    ];
    this.updatePhotoEdit((prev) => ({ ...prev, curves: { ...PLAIN_CURVES, all } }));
  }

  private guess(): Partial<ColorAdjustments> {
    const { bitmap } = this.state();
    return bitmap ? computeAutoEnhance(bitmap.pixels) : {};
  }

  /** Paints over what a stroke covers with the likest place around it. */
  heal(line: readonly MarkupPoint[], reach: number): void {
    const { bitmap, photoEdit } = this.state();
    const [first] = line;
    if (!bitmap || !first) return;
    const place = placeInSource(bitmap, photoEdit.transform);
    const [middle, beside] = [place(first), place({ x: first.x + reach, y: first.y })];
    const radius = Math.hypot(
      beside.x - middle.x,
      ((beside.y - middle.y) * bitmap.height) / bitmap.width,
    );
    const points = line.map(place);
    const { pixels, width, height } = bitmap;
    const from = sourceFor(pixels, width, height, points, radius);
    this.updatePhotoEdit((prev) => ({
      ...prev,
      retouch: [...prev.retouch, { points, radius, from }],
    }));
  }

  /** The mean colour of a few pixels around a place, as they were read. */
  private colorAt(at: MarkupPoint): readonly [number, number, number] | null {
    const { bitmap, photoEdit } = this.state();
    if (!bitmap) return null;
    const { pixels, width, height } = bitmap;
    const { x, y } = placeInSource(bitmap, photoEdit.transform)(at);
    const sum: [number, number, number] = [0, 0, 0];
    let count = 0;
    for (let row = -2; row <= 2; row += 1)
      for (let column = -2; column <= 2; column += 1) {
        const px = Math.floor(x * width) + column;
        const py = Math.floor(y * height) + row;
        if (px < 0 || py < 0 || px >= width || py >= height) continue;
        const from = (py * width + px) * 4;
        for (const channel of [0, 1, 2] as const) sum[channel] += pixels[from + channel] ?? 0;
        count += 1;
      }
    return count === 0 ? null : [sum[0] / count, sum[1] / count, sum[2] / count];
  }

  /** What was pointed at is grey from now on. */
  balance(at: MarkupPoint): void {
    const color = this.colorAt(at);
    if (color) this.adjust(balanceFor(color, this.state().photoEdit));
  }

  /** The colour that was pointed at, 0..360, or null for a grey one. */
  hueAt(at: MarkupPoint): number | null {
    const color = this.colorAt(at);
    return color && Math.max(...color) - Math.min(...color) >= 8 ? hueOf(...color) : null;
  }

  shift(hue: number, patch: Partial<SelectiveColor>, last = false): void {
    this.updatePhotoEdit((prev) => {
      const plain = { hue, range: REACH, turn: 0, saturation: 0, brightness: 0 };
      const own = prev.selective.find((one) => one.hue === hue) ?? plain;
      const others = prev.selective.filter((one) => one.hue !== hue);
      return { ...prev, selective: [...others, { ...own, ...patch }] };
    }, `colour ${hue}`);
    if (last) this.settle();
  }

  /** Gives the frame a shape, its width by its height, or lets it be pulled as one likes. */
  shape(cropShape: number | null): void {
    const { bitmap, photoEdit } = this.state();
    if (!bitmap) return;
    const { rotation } = photoEdit.transform;
    const swapped = rotation === 90 || rotation === 270;
    const own = bitmap.width / bitmap.height;
    const aspect = swapped ? 1 / own : own;
    this.set({
      cropShape,
      ...(cropShape === null ? {} : { cropDraft: shapedCrop(WHOLE, cropShape / aspect) }),
    });
  }

  /** Straight again, and with nothing cut off. */
  resetFrame(): void {
    this.updatePhotoEdit((prev) => ({
      ...prev,
      transform: { ...prev.transform, straighten: 0, vertical: 0, horizontal: 0 },
    }));
    this.set({ cropDraft: WHOLE, cropShape: null });
  }

  lean(
    key: 'straighten' | 'vertical' | 'horizontal',
    value: number,
    /** The change is over. */
    last = false,
  ): void {
    this.updatePhotoEdit(
      (prev) => ({ ...prev, transform: { ...prev.transform, [key]: value } }),
      `lean ${key}`,
    );
    if (last) this.settle();
  }

  /** Shows all of the photo in its frame. */
  frame(): void {
    this.crop(true);
    this.set({ cropDraft: this.state().photoEdit.transform.crop ?? WHOLE });
  }

  /** Cuts the photo to its frame, when there is one, and says nothing. */
  keepCrop(): void {
    const { cropping, cropDraft, photoEdit } = this.state();
    if (!cropping) return;
    const { x, y, width, height } = cropDraft;
    const whole = x < 0.001 && y < 0.001 && width > 0.998 && height > 0.998;
    const next = whole ? null : cropDraft;
    const { crop } = photoEdit.transform;
    const same =
      next === crop ||
      (next !== null &&
        crop !== null &&
        (['x', 'y', 'width', 'height'] as const).every((key) => next[key] === crop[key]));
    if (!same)
      this.updatePhotoEdit((prev) => ({
        ...prev,
        transform: { ...prev.transform, crop: next },
        markup: mapMarkup(prev.markup, croppedFrom(crop, next)),
      }));
    this.set({ cropping: false, cropShape: null });
  }

  isChanged(): boolean {
    return isPhotoEdited(this.state().photoEdit);
  }
}
