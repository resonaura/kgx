/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  FORMATS,
  type DiskFormat,
  type PartWish,
  type StorageDisk,
  type StoragePart,
} from '../../../core/storage.js';

/** No part is smaller than this: some formats do not work below it. */
export const LEAST = 64_000_000;
const STEP = 1_000_000;

/** A part in the plan of a person. One that is there already has the least that its files need. */
export interface Slice extends PartWish {
  readonly key: string;
  readonly least: number;
  /** What is free right after it. */
  readonly gap: number;
  /** It goes on as it is: this format cannot be made larger or smaller. */
  readonly fixed: boolean;
  /** What it has now, for one that stays. */
  readonly was?: StoragePart;
}

/** The parts in their order on the disk. None that is there already can begin elsewhere. */
export interface Plan {
  readonly bytes: number;
  /** What is free before the first of them. */
  readonly lead: number;
  readonly slices: readonly Slice[];
  readonly next: number;
}

export const isFormat = (format: string): format is DiskFormat =>
  FORMATS.some((one) => one === format);
const RESIZABLE: readonly string[] = ['btrfs', 'ext4'];

const whole = (bytes: number): number => Math.floor(bytes / STEP) * STEP;
export const freeIn = ({ lead, slices }: Plan): number =>
  slices.reduce((sum, { gap }) => sum + gap, lead);

/** Says of each part where it begins, from what lies before it. */
function placed(plan: Plan): Plan {
  let at = plan.lead;
  const slices = plan.slices.map((slice) => {
    const start = at;
    at += slice.bytes + slice.gap;
    return slice.start === start ? slice : { ...slice, start };
  });
  return { ...plan, slices };
}

export function planOf(disk: StorageDisk): Plan {
  let end = 0;
  let lead = 0;
  const gaps: number[] = [];
  const parts = [...disk.parts].sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
  parts.forEach(({ start = end, bytes }, at) => {
    const gap = Math.max(0, start - end);
    if (at === 0) lead = gap;
    else gaps.push(gap);
    end = Math.max(end, start) + bytes;
  });
  gaps.push(Math.max(0, disk.bytes - end));
  const slices = parts.map((part, at): Slice => {
    const used = part.volumes.reduce((sum, volume) => sum + (volume.used ?? 0), 0);
    const can =
      RESIZABLE.includes(part.format) &&
      part.volumes.every((one) => one.used !== undefined && !one.encrypted);
    return {
      key: part.id,
      id: part.id,
      name: part.name,
      format: isFormat(part.format) ? part.format : 'ext4',
      start: 0,
      bytes: part.bytes,
      gap: gaps[at] ?? 0,
      // A tenth more than the files take, as a file system needs some room to move them.
      least: can ? Math.min(part.bytes, Math.max(LEAST, Math.ceil(used * 1.1))) : part.bytes,
      fixed: !can,
      was: part,
    };
  });
  return placed({
    bytes: disk.bytes,
    lead: slices.length === 0 ? disk.bytes : lead,
    slices,
    next: 1,
  });
}

export const change = (plan: Plan, key: string, patch: Partial<Slice>): Plan => ({
  ...plan,
  slices: plan.slices.map((one) => (one.key === key ? { ...one, ...patch } : one)),
});

/**
 * Moves the end of a part. It grows into what is free after it, and then into a new part there; one
 * that has files does not give way, as they would have to be moved.
 */
export function moveBorder(plan: Plan, at: number, by: number): Plan {
  const left = plan.slices[at];
  if (!left || left.fixed || !Number.isFinite(by)) return plan;
  const next = plan.slices[at + 1];
  const right = next?.id === undefined ? next : undefined;
  const step = whole(Math.abs(by)) * Math.sign(by);
  const most = left.gap + (right ? right.bytes - right.least : 0);
  const moved = Math.max(left.least - left.bytes, Math.min(most, step));
  if (moved === 0) return plan;
  // What is given up goes to the new part where that one begins right here.
  const shares = moved < 0 && right !== undefined && left.gap === 0;
  const fromGap = moved < 0 ? (shares ? 0 : moved) : Math.min(left.gap, moved);
  const wider = change(plan, left.key, { bytes: left.bytes + moved, gap: left.gap - fromGap });
  return placed(
    right ? change(wider, right.key, { bytes: right.bytes - (moved - fromGap) }) : wider,
  );
}

/** Sets how large a part is, as far as what is around it allows that. */
export function resize(plan: Plan, key: string, bytes: number): Plan {
  const at = plan.slices.findIndex((one) => one.key === key);
  const slice = plan.slices[at];
  return slice ? moveBorder(plan, at, bytes - slice.bytes) : plan;
}

/** A new part in the free room after the chosen one, or in the largest, or in half of the chosen. */
export function add(plan: Plan, beside: string | null, name: string): Plan | undefined {
  const put = (from: Plan, after: number, bytes: number, gap: number): Plan =>
    placed({
      ...from,
      next: plan.next + 1,
      slices: [
        ...from.slices.slice(0, after + 1),
        {
          key: `new-${plan.next}`,
          name,
          format: 'ext4',
          start: 0,
          bytes,
          least: LEAST,
          gap,
          fixed: false,
        },
        ...from.slices.slice(after + 1),
      ],
    });
  const rooms = [plan.lead, ...plan.slices.map(({ gap }) => gap)];
  const own = plan.slices.findIndex((one) => one.key === beside);
  const large = rooms.indexOf(Math.max(...rooms));
  const room = own >= 0 && whole(rooms[own + 1] ?? 0) >= LEAST ? own + 1 : large;
  const free = rooms[room] ?? 0;
  if (whole(free) >= LEAST) {
    const before = plan.slices[room - 1];
    const without = before ? change(plan, before.key, { gap: 0 }) : { ...plan, lead: 0 };
    return put(without, room - 1, whole(free), free - whole(free));
  }
  const chosen = plan.slices[own];
  if (!chosen || chosen.fixed) return undefined;
  const half = whole(Math.min(chosen.bytes / 2, chosen.bytes - chosen.least));
  if (half < LEAST) return undefined;
  return put(
    change(plan, chosen.key, { bytes: chosen.bytes - half, gap: 0 }),
    own,
    half,
    chosen.gap,
  );
}

/** What a part had is free then. */
export function remove(plan: Plan, key: string): Plan {
  const at = plan.slices.findIndex((one) => one.key === key);
  const gone = plan.slices[at];
  if (!gone) return plan;
  const free = gone.bytes + gone.gap;
  const before = plan.slices[at - 1];
  const wider = before
    ? change(plan, before.key, { gap: before.gap + free })
    : { ...plan, lead: plan.lead + free };
  return placed({ ...wider, slices: wider.slices.filter((one) => one.key !== key) });
}

/** What the plan does to what is there: this is what the person agrees to. */
export function deedsOf(disk: StorageDisk, plan: Plan) {
  const kept = new Map(plan.slices.flatMap((one) => (one.id === undefined ? [] : [[one.id, one]])));
  return {
    lost: disk.parts.filter(({ id }) => !kept.has(id)),
    made: plan.slices.filter(({ id }) => id === undefined),
    resized: disk.parts.filter((part) => {
      const now = kept.get(part.id);
      return now !== undefined && Math.abs(now.bytes - part.bytes) >= STEP;
    }),
  };
}

export const isSame = (disk: StorageDisk, plan: Plan): boolean => {
  const { lost, made, resized } = deedsOf(disk, plan);
  return lost.length + made.length + resized.length === 0;
};

/** Names that these formats can have. */
export function nameFits(name: string, format: DiskFormat): boolean {
  const text = name.trim();
  if (text === '' || /[/\0]/.test(text)) return false;
  const bytes = new TextEncoder().encode(text).length;
  if (format === 'vfat')
    return /^[\x20-\x7e]+$/.test(text) && !/["*+,.:;<=>?[\\\]|]/.test(text) && bytes <= 11;
  return bytes <= (format === 'exfat' ? 15 : format === 'ext4' ? 16 : 255);
}
