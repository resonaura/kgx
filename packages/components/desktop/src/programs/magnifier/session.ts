/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import type { ScreenPicture } from '../../core/screen/port.js';
import { cutPicture, turned } from '../../core/screen/scale.js';
import { createValue, type Value } from '../../core/value.js';
import type { Said } from '../../locale/phrase.js';
import { encodePng } from '../media/png.js';
import { bytesToDataUrl } from '../media/types.js';
import { decodeImageBytes } from '../viewer/decode.js';
import type { MagnifierHost } from './host.js';
import { filtered, PLAIN, type Duo, type Filters, type Tint } from './model/filters.js';
import { kept, MOST_SHOTS, type Kept, type Reading, type Shot } from './model/keep.js';
import { FIRST_AIM, moved, seenOf, zoomed, type Aim, type Size } from './model/view.js';
import { ReaderDesk } from './reader.js';

/** One of the two places for a picture. */
export type Side = 'main' | 'beside';
export interface MagnifierView {
  readonly aim: Aim;
  /** What was there when the person held the picture. */
  readonly held: ScreenPicture | null;
  /** Pictures that were taken, by their paths, in place of what is seen now. */
  readonly shot: string | null;
  readonly beside: string | null;
  readonly shots: Readonly<Record<string, ScreenPicture>>;
  readonly trouble: Said | null;
}
export interface Painted {
  readonly picture: ScreenPicture;
  readonly x: number;
  readonly y: number;
}

const FIRST_VIEW: MagnifierView = {
  aim: FIRST_AIM,
  held: null,
  shot: null,
  beside: null,
  shots: {},
  trouble: null,
};
/** Small pictures of the strip. */
const SMALL = { width: 144, height: 90 };
/** Reading takes no more pixels than this. */
const READ_MOST = 2600;
const PICTURE_MOST = 4096;

const said = (error: unknown): Said =>
  error instanceof Error && error.message ? error.message : String(error);
const two = (value: number): string => String(value).padStart(2, '0');

export class MagnifierSession {
  readonly look: Value<Kept>;
  readonly view = createValue<MagnifierView>(FIRST_VIEW);
  readonly reader: ReaderDesk;
  /** The size of the places for pictures, as the stage has told last. */
  private stage: Size = SMALL;
  private shown = 0;
  /** The two colours that stand for all others in the theme of the window. */
  duo: Duo | null = null;

  constructor(
    readonly host: MagnifierHost,
    private readonly store?: StorePort,
  ) {
    this.look = createValue(kept(store?.load() ?? null));
    this.reader = new ReaderDesk(host, () => this.look.state().reading);
  }

  get optics() {
    return this.host.optics;
  }
  prefer(patch: Partial<Kept>): void {
    this.look.set((was) => ({ ...was, ...patch }));
    this.store?.save(JSON.stringify(this.look.state()));
  }
  preferReading(patch: Partial<Reading>): void {
    this.prefer({ reading: { ...this.look.state().reading, ...patch } });
  }
  set(patch: Partial<MagnifierView>): void {
    this.view.set((was) => ({ ...was, ...patch }));
  }
  readonly attempt = (work: () => Promise<unknown>): void => {
    this.set({ trouble: null });
    work().catch((error: unknown) => this.set({ trouble: said(error) }));
  };

  /** A window looks at it. Tells how to end that. */
  show(): () => void {
    this.shown += 1;
    if (this.shown === 1) this.attempt(() => this.resume(false));
    return () => {
      this.shown -= 1;
      if (this.shown > 0) return;
      this.reader.close();
      // No camera stays on without a window.
      this.optics.close();
    };
  }
  private async resume(asked: boolean): Promise<void> {
    const { sources } = this.optics.state();
    const { source } = this.look.state();
    const first = sources.find(({ id }) => id === source) ?? sources[0];
    if (first) await this.optics.open(first.id, asked);
  }
  readonly choose = (id: string): void => {
    this.prefer({ source: id });
    this.set({ held: null, shot: null, beside: null, aim: { ...FIRST_AIM } });
    this.attempt(() => this.optics.open(id, true));
  };
  readonly again = (): void => this.attempt(() => this.resume(true));

  // --- what is seen ---

  /** The picture of a side. Null for the live one. */
  still(side: Side): ScreenPicture | null {
    const { held, shot, beside, shots } = this.view.state();
    const path = side === 'main' ? shot : beside;
    return path === null ? held : (shots[path] ?? null);
  }
  get live(): boolean {
    const { held, shot } = this.view.state();
    return held === null && shot === null;
  }
  size(side: Side = 'main'): Size | null {
    const still = this.still(side);
    if (still) return still;
    if (side === 'beside' || !this.live) return null;
    const { width, height, phase } = this.optics.state();
    return phase === 'live' && width > 0 && height > 0 ? { width, height } : null;
  }
  get filters(): Filters {
    return this.look.state().filters;
  }
  filter(patch: Partial<Filters>): void {
    this.prefer({ filters: { ...this.filters, ...patch } });
  }
  tint(tint: Tint): void {
    this.filter({ tint: this.filters.tint === tint ? 'none' : tint });
  }

  private async cut(side: Side, stage: Size, aim: Aim): Promise<Painted | null> {
    const size = this.size(side);
    if (!size) return null;
    const { area, on } = seenOf(size, stage, aim);
    const [width, height] = aim.turns % 2 === 0 ? [on.width, on.height] : [on.height, on.width];
    if (width < 1 || height < 1) return null;
    const still = this.still(side);
    const picture = still
      ? cutPicture(still, area, width, height)
      : await this.optics.look(area, width, height);
    return picture && { picture: turned(picture, aim.turns), x: on.x, y: on.y };
  }
  /** What a side shows on a stage of this many pixels. */
  async paint(side: Side, stage: Size): Promise<Painted | null> {
    if (side === 'main') this.follow();
    const painted = await this.cut(side, stage, this.view.state().aim);
    return painted && { ...painted, picture: filtered(painted.picture, this.filters, this.duo) };
  }
  /** The screen goes with the pointer. */
  private follow(): void {
    const at = this.look.state().follow && this.live ? this.optics.pointer?.() : null;
    const size = at && this.size();
    if (!at || !size) return;
    const { aim } = this.view.state();
    const next = { ...aim, turns: 0, x: at.x / size.width, y: at.y / size.height };
    if (next.x !== aim.x || next.y !== aim.y) this.set({ aim: next });
  }

  // --- where it looks ---

  measure(stage: Size): void {
    this.stage = stage;
  }
  private aimed(change: (size: Size, aim: Aim) => Aim): void {
    const size = this.size();
    if (size) this.set({ aim: change(size, this.view.state().aim) });
  }
  readonly zoom = (zoom: number, at?: { readonly x: number; readonly y: number }): void =>
    this.aimed((size, aim) => zoomed(size, this.stage, aim, zoom, at));
  readonly move = (dx: number, dy: number): void =>
    this.aimed((size, aim) => moved(size, this.stage, aim, dx, dy));
  readonly turn = (by: number): void => {
    const { aim } = this.view.state();
    // The middle stays the middle: it turns with the picture.
    const [x, y] = by > 0 ? [1 - aim.y, aim.x] : [aim.y, 1 - aim.x];
    this.set({ aim: { ...aim, x, y, turns: (aim.turns + by + 4) % 4 } });
  };

  // --- holding and taking ---

  /** Every pixel of what is seen now. */
  private async whole(): Promise<ScreenPicture | null> {
    const still = this.still('main');
    if (still) return still;
    const size = this.size();
    if (!size) return null;
    return this.optics.look({ x: 0, y: 0, ...size }, size.width, size.height);
  }
  readonly hold = (): void => {
    if (!this.live) {
      this.set({ held: null, shot: null, beside: null });
      return;
    }
    this.attempt(async () => this.set({ held: await this.whole() }));
  };
  readonly light = (): void => {
    const { lamp } = this.optics.state();
    if (lamp !== null && this.live) this.attempt(() => this.optics.light(!lamp));
    else this.filter({ boost: !this.filters.boost });
  };
  get lit(): boolean {
    return (this.live && this.optics.state().lamp === true) || this.filters.boost;
  }

  readonly take = (): void =>
    this.attempt(async () => {
      const { aim } = this.view.state();
      const whole = await this.whole();
      if (!whole) return;
      const { filters } = this;
      const small = cutOf(whole, SMALL, aim);
      const made = this.host.now();
      const when = new Date(made);
      const day = [when.getFullYear(), two(when.getMonth() + 1), two(when.getDate())].join('-');
      const time = [when.getHours(), when.getMinutes(), when.getSeconds()].map(two).join('.');
      const upright = turned(whole, aim.turns);
      const path = await this.host.files.write(
        `Magnifier ${day} ${time}.png`,
        encodePng(new Uint8Array(upright.pixels), upright.width, upright.height),
      );
      const shot: Shot = {
        path,
        made,
        filters,
        aim: { ...aim, turns: 0 },
        small: bytesToDataUrl(
          encodePng(
            new Uint8Array(filtered(small, filters, this.duo).pixels),
            small.width,
            small.height,
          ),
          'image/png',
        ),
      };
      this.prefer({ shots: [shot, ...this.look.state().shots].slice(0, MOST_SHOTS) });
    });

  private async load(path: string): Promise<ScreenPicture> {
    // It may have been written on since.
    const bytes = await this.host.files.read(path);
    if (!bytes) {
      this.forget(path);
      throw new Error('The picture is no longer there.');
    }
    const { pixels, width, height } = await decodeImageBytes(bytes, path, PICTURE_MOST);
    const picture = { width, height, pixels: new Uint8ClampedArray(pixels) };
    this.view.set((was) => ({ ...was, shots: { ...was.shots, [path]: picture } }));
    return picture;
  }
  /** Shows one that was taken, as it was seen. */
  readonly open = (shot: Shot): void =>
    this.attempt(async () => {
      this.reader.close();
      await this.load(shot.path);
      this.set({ shot: shot.path, beside: null, held: null, aim: shot.aim });
      this.prefer({ filters: shot.filters });
    });
  /** Puts one beside what is seen, or takes it away again. */
  readonly compare = (shot: Shot): void => {
    if (this.view.state().beside === shot.path) return this.set({ beside: null });
    this.attempt(async () => {
      await this.load(shot.path);
      this.set({ beside: shot.path });
    });
  };
  /** Takes it out of the strip. The file stays. */
  forget(path: string): void {
    const { shot, beside, shots } = this.view.state();
    const { [path]: _, ...rest } = shots;
    this.set({
      shots: rest,
      shot: shot === path ? null : shot,
      beside: beside === path ? null : beside,
    });
    this.prefer({ shots: this.look.state().shots.filter((one) => one.path !== path) });
  }
  /** After another program has been in front: pictures may be other ones now. */
  refresh(): void {
    const { shot, beside } = this.view.state();
    for (const path of [shot, beside]) if (path !== null) this.attempt(() => this.load(path));
  }

  // --- reading ---

  readonly read = (): void => {
    const { phase } = this.reader.state.state();
    if (phase !== 'shut') return this.reader.close();
    void this.reader.open(async () => {
      const size = this.size();
      if (!size) return null;
      const { aim } = this.view.state();
      const { area } = seenOf(size, this.stage, aim);
      const by = Math.min(1, READ_MOST / Math.max(area.width, area.height));
      const [width, height] = [Math.round(area.width * by), Math.round(area.height * by)];
      const still = this.still('main');
      const part = still
        ? cutPicture(still, area, width, height)
        : await this.optics.look(area, width, height);
      return part && turned(part, aim.turns);
    });
  };
  /** Everything as it was before filters. */
  readonly plain = (): void => this.prefer({ filters: PLAIN });
}

/** A part as large as a small picture; it fills all of it. */
function cutOf(whole: ScreenPicture, to: Size, aim: Aim): ScreenPicture {
  const { area } = seenOf(
    whole,
    aim.turns % 2 === 0 ? to : { width: to.height, height: to.width },
    aim,
  );
  const by = Math.min(to.width / area.width, to.height / area.height);
  return turned(
    cutPicture(
      whole,
      area,
      Math.max(1, Math.round(area.width * by)),
      Math.max(1, Math.round(area.height * by)),
    ),
    aim.turns,
  );
}
