/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Triple } from '../../core/color/matrix.js';
import { difference, rgbToXyz, xyzToLab } from '../../core/color/spaces.js';
import { checkProfile, repairProfile, type Finding } from '../../core/icc/check.js';
import type { ColorDevice, ColorPort, ProfileEntry, ProfilePlace } from '../../core/icc/port.js';
import { Profile } from '../../core/icc/profile.js';
import type { Intent } from '../../core/icc/transform.js';
import { createValue } from '../../core/value.js';
import { phrase, type Said } from '../../locale/phrase.js';
import type { ColorFilter, FilterBook } from '../filters/filter.js';
import {
  CHANNELS_OF,
  fromLab,
  spaceOf,
  toLab,
  type Converted,
  type Model,
} from './model/convert.js';
import type { Plot } from './model/gamut.js';

export const TABS = ['aid', 'profiles', 'devices', 'filters', 'calculator'] as const;
export type Tab = (typeof TABS)[number];

/** What First Aid has said of one profile. */
export interface AidEntry {
  readonly id: string;
  readonly name: string;
  readonly path: string | undefined;
  readonly findings: readonly (Finding & { readonly fixed: boolean })[];
  /** The profile could not be read or written at all. */
  readonly failed?: Said;
}
export interface AidRun {
  readonly work: 'verify' | 'repair';
  readonly entries: readonly AidEntry[];
  readonly of: number;
  readonly done: boolean;
}

export interface Side {
  readonly model: Model;
  /** Null takes the usual profile of its kind. */
  readonly profile: string | null;
}

export interface ColorLook {
  readonly tab: Tab;
  readonly profile: string | null;
  readonly shut: readonly ProfilePlace[];
  readonly plot: Plot;
  /** The profile that stays in the plot while others are looked at. */
  readonly held: string | null;
  /** The tag that is looked into. */
  readonly tag: string | null;
  readonly device: string | null;
  readonly filter: string;
  readonly aid: AidRun | null;
  readonly from: Side;
  readonly to: Side;
  readonly values: readonly number[];
  readonly intent: Intent;
  readonly trouble: Said | null;
}

export interface ColorHost {
  readonly copy: (text: string) => void;
  /** Asks for a file with a profile. */
  readonly choose?: () => Promise<{ readonly name: string; readonly bytes: Uint8Array } | null>;
  readonly save?: (name: string, bytes: Uint8Array) => Promise<void>;
  /** Asks for a document or a picture, and gives it back as it is seen through the filter. */
  readonly filter?: (
    filter: ColorFilter,
  ) => Promise<{ readonly name: string; readonly bytes: Uint8Array } | null>;
  /** Leaves the screen a moment to draw what has been said so far. */
  readonly rest?: () => Promise<void>;
}

const FAILED = phrase('This profile cannot be read.');
const said = (error: unknown): Said => (error instanceof Error ? error.message : FAILED);
const pause = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

export class ColorSession {
  readonly view = createValue<ColorLook>({
    tab: 'profiles',
    profile: null,
    shut: [],
    plot: 'lab',
    held: null,
    tag: null,
    device: null,
    filter: 'mono',
    aid: null,
    from: { model: 'rgb', profile: null },
    to: { model: 'lab', profile: null },
    values: [46, 134, 222],
    intent: 'relative',
    trouble: null,
  });
  private readonly read = new Map<string, Profile | Said | null>();
  /** Counts what was read, so that a view hears of it. */
  readonly known = createValue(0);

  constructor(
    readonly port: ColorPort,
    readonly filters: FilterBook,
    readonly host: ColorHost,
  ) {}

  set(patch: Partial<ColorLook>): void {
    this.view.set((state) => ({ ...state, ...patch }));
  }
  attempt(work: () => Promise<unknown>): void {
    this.set({ trouble: null });
    work().catch((error: unknown) => this.set({ trouble: said(error) }));
  }

  entry(id: string | null): ProfileEntry | undefined {
    return id === null ? undefined : this.port.state().profiles.find((one) => one.id === id);
  }
  /** The profile that is shown: the chosen one, or that of the display. */
  get shown(): ProfileEntry | undefined {
    const { profiles, devices } = this.port.state();
    const display = devices.find(({ kind }) => kind === 'display')?.current ?? null;
    return this.entry(this.view.state().profile) ?? this.entry(display) ?? profiles[0];
  }
  get device(): ColorDevice | undefined {
    const { devices } = this.port.state();
    return devices.find(({ id }) => id === this.view.state().device) ?? devices[0];
  }
  /** A profile as far as it is known; what is not is read, and `known` tells when it is there. */
  profile(id: string | undefined): Profile | Said | null {
    if (id === undefined) return null;
    const had = this.read.get(id);
    if (had !== undefined) return had;
    this.read.set(id, null);
    this.port
      .read(id)
      .then((bytes) => new Profile(bytes))
      .catch(said)
      .then((found) => {
        this.read.set(id, found);
        this.known.set((count) => count + 1);
      })
      .catch((error: unknown) => this.set({ trouble: said(error) }));
    return null;
  }
  private forget(id: string): void {
    this.read.delete(id);
    this.known.set((count) => count + 1);
  }

  select(profile: string): void {
    this.set({ profile, tag: null, trouble: null });
  }
  /** Goes to the next profile of the list as it is seen. */
  step(by: number, seen: readonly ProfileEntry[]): void {
    const at = seen.findIndex(({ id }) => id === this.shown?.id);
    const next = seen[Math.max(0, Math.min(seen.length - 1, at + by))];
    if (next) this.select(next.id);
  }
  async add(): Promise<void> {
    const file = await this.host.choose?.();
    if (!file) return;
    // Nothing is taken in that is no profile.
    const profile = new Profile(file.bytes);
    const name = profile.text('desc') ?? file.name.replace(/\.[^.]+$/, '');
    this.select(await this.port.add(name, file.bytes));
    this.set({ tab: 'profiles' });
  }
  async export(entry: ProfileEntry): Promise<void> {
    await this.host.save?.(`${entry.name}.icc`, await this.port.read(entry.id));
  }
  async remove(entry: ProfileEntry): Promise<void> {
    await this.port.remove(entry.id);
    this.read.delete(entry.id);
    const { profile, held } = this.view.state();
    this.set({
      ...(profile === entry.id ? { profile: null, tag: null } : {}),
      ...(held === entry.id ? { held: null } : {}),
    });
  }

  /** Looks at every profile, and with `repair` puts right what can be, saying it as it goes. */
  async aid(work: AidRun['work']): Promise<void> {
    if (this.view.state().aid?.done === false) return;
    const { profiles } = this.port.state();
    let run: AidRun = { work, entries: [], of: profiles.length, done: false };
    this.set({ aid: run });
    for (const entry of profiles) {
      const next = await this.look(entry, work);
      run = { ...run, entries: [...run.entries, next] };
      this.set({ aid: run });
      await (this.host.rest ?? pause)();
    }
    this.set({ aid: { ...run, done: true } });
  }
  private async look(
    { id, name, path, locked }: ProfileEntry,
    work: AidRun['work'],
  ): Promise<AidEntry> {
    const about = { id, name, path };
    try {
      const bytes = await this.port.read(id);
      const findings = checkProfile(bytes);
      const can = work === 'repair' && !locked && findings.some((one) => one.can);
      if (can) {
        await this.port.save(id, repairProfile(bytes));
        this.forget(id);
      }
      return { ...about, findings: findings.map((one) => ({ ...one, fixed: can && one.can })) };
    } catch (error) {
      return { ...about, findings: [], failed: said(error) };
    }
  }

  /** The profiles that a side of the calculator can take. */
  fitting({ model }: Side): readonly ProfileEntry[] {
    const space = spaceOf(model);
    return space === null ? [] : this.port.state().profiles.filter((one) => one.space === space);
  }
  profileOf(side: Side): ProfileEntry | undefined {
    const all = this.fitting(side);
    return (
      all.find(({ id }) => id === side.profile) ?? all.find(({ id }) => id === 'srgb') ?? all[0]
    );
  }
  private readOf(side: Side): Profile | undefined {
    const found = this.profile(this.profileOf(side)?.id);
    return found instanceof Profile ? found : undefined;
  }
  /** The colour that is asked for, under the light that profiles meet in. */
  get lab(): Triple | null {
    const { from, values, intent } = this.view.state();
    return toLab(from.model, values, this.readOf(from), intent);
  }
  get converted(): Converted | null {
    const { to, intent } = this.view.state();
    const { lab } = this;
    return lab && fromLab(to.model, lab, this.readOf(to), intent);
  }
  setValue(at: number, value: number): void {
    const { from, values } = this.view.state();
    const channel = CHANNELS_OF[from.model][at];
    if (!channel || !Number.isFinite(value)) return;
    const next = Math.min(channel.most, Math.max(channel.least, value));
    this.set({ values: values.map((one, index) => (index === at ? next : one)) });
  }
  /** The colour stays the same when the numbers are asked for in another way. */
  setFrom(patch: Partial<Side>): void {
    const { from, intent } = this.view.state();
    const { lab } = this;
    const next = { ...from, ...patch };
    const values = lab && fromLab(next.model, lab, this.readOf(next), intent)?.values;
    this.set({
      from: next,
      values: values ?? CHANNELS_OF[next.model].map(({ least, most }) => (least + most) / 2),
    });
  }
  swap(): void {
    const { from, to } = this.view.state();
    const { converted } = this;
    if (converted) this.set({ from: to, to: from, values: converted.values });
  }
  /** Takes a colour from the screen. */
  async pick(): Promise<void> {
    const rgb = await this.port.pick?.();
    if (!rgb) return;
    const { from, intent } = this.view.state();
    const lab = xyzToLab(rgbToXyz('srgb', rgb));
    const found = fromLab(from.model, lab, this.readOf(from), intent);
    if (found) this.set({ values: found.values });
  }
  /** How far the colour is from what it becomes. */
  get distance(): number | null {
    const { lab, back } = this;
    return lab && back ? difference(lab, back) : null;
  }
  /** What the converted numbers look like. */
  get back(): Triple | null {
    const { to, intent } = this.view.state();
    const { converted } = this;
    return converted && toLab(to.model, converted.values, this.readOf(to), intent);
  }

  /** Puts a file through a filter and asks where the new one goes. */
  async applyTo(filter: ColorFilter): Promise<void> {
    const file = await this.host.filter?.(filter);
    if (file) await this.host.save?.(file.name, file.bytes);
  }
}
