/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { GpuStat } from '@kgx/desktop/programs';
import { basename } from 'node:path';
import { countIn, fieldsOf, linkOf, namesIn, numberIn, textOf, type Roots } from './files.js';

/** What one process did with the graphics: the time of its engines, by the card they are of. */
export type GpuUse = ReadonlyMap<string, number>;

/** How long the open cards of a process are known before they are looked for again. */
const KNOWN_MS = 10_000;

interface Known {
  readonly at: number;
  readonly count: number;
  readonly open: readonly string[];
}

/**
 * The time each process kept the engines of a card busy, as the drivers tell it of an open card.
 * To look through all that is open costs much more than to read those, so it is done now and then.
 */
export class GpuClients {
  private readonly known = new Map<number, Known>();

  constructor(private readonly roots: Roots) {}

  /** `null` where the driver does not tell, or not this person. */
  of(pid: number, descriptors: readonly string[] | null, at: number): GpuUse | null {
    if (!descriptors) return null;
    const folder = `${this.roots.proc}/${pid}`;
    let known = this.known.get(pid);
    if (!known || known.count !== descriptors.length || at - known.at > KNOWN_MS) {
      known = {
        at,
        count: descriptors.length,
        open: descriptors.filter((name) => linkOf(`${folder}/fd/${name}`)?.startsWith('/dev/dri/')),
      };
      this.known.set(pid, known);
    }
    const clients = new Set<string>();
    const use = new Map<string, number>();
    for (const name of known.open) {
      const fields = fieldsOf(textOf(`${folder}/fdinfo/${name}`) ?? '');
      const card = fields.get('drm-pdev') ?? fields.get('drm-driver');
      const client = fields.get('drm-client-id');
      // The same client is often open more than once.
      if (card === undefined || client === undefined || clients.has(`${card} ${client}`)) continue;
      clients.add(`${card} ${client}`);
      let ns: number | null = null;
      for (const key of fields.keys())
        if (key.startsWith('drm-engine-') && !key.startsWith('drm-engine-capacity-'))
          ns = (ns ?? 0) + numberIn(fields, key);
      if (ns !== null) use.set(card, (use.get(card) ?? 0) + ns / 1_000_000);
    }
    return known.open.length > 0 && use.size === 0 ? null : use;
  }

  keep(pids: ReadonlySet<number>): void {
    for (const pid of this.known.keys()) if (!pids.has(pid)) this.known.delete(pid);
  }
}

const VENDORS: Readonly<Record<string, string>> = {
  '0x8086': 'Intel',
  '0x1002': 'AMD',
  '0x10de': 'NVIDIA',
  '0x1af4': 'Virtio',
  '0x106b': 'Apple',
};
/** The part of the memory that belongs to graphics inside of a processor is not larger. */
const SMALL = 1024 ** 3;

const first = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The cards, with how busy they were. Where a driver does not tell that, its clients do. */
export function readGpus({ sys }: Roots, during: GpuUse, ms: number): readonly GpuStat[] {
  const folder = `${sys}/class/drm`;
  return (namesIn(folder) ?? [])
    .filter((name) => /^card\d+$/.test(name))
    .map((id) => {
      const device = `${folder}/${id}/device`;
      const driver = basename(linkOf(`${device}/driver`) ?? '');
      const uevent = textOf(`${device}/uevent`) ?? '';
      const slot = /^PCI_SLOT_NAME=(.+)$/m.exec(uevent)?.[1];
      const vendor = VENDORS[textOf(`${device}/vendor`)?.trim() ?? ''];
      const total = countIn(`${device}/mem_info_vram_total`);
      const percent = countIn(`${device}/gpu_busy_percent`);
      const spent = during.get(slot ?? driver) ?? during.get(driver) ?? 0;
      const busy = percent === null ? (ms > 0 ? spent / ms : 0) : percent / 100;
      // Graphics of Intel inside of a processor lie on the first bus, and a card of its own not.
      const inside =
        slot === undefined ||
        (total === null ? slot.startsWith('0000:00:') : total <= SMALL) ||
        driver.startsWith('virtio');
      return {
        id,
        name: `${vendor ?? (first(driver) || id)} Graphics`,
        kind: inside ? 'integrated' : 'discrete',
        busy: Math.min(1, Math.max(0, busy)),
        memoryUsed: countIn(`${device}/mem_info_vram_used`),
        memoryTotal: total,
      } satisfies GpuStat;
    });
}
