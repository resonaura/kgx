/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SemanticColorToken } from '@kgx/ir';
import type { StorageFind } from '../../../core/storage.js';
import type { Message } from '../../../locale/messages.js';

/** A piece of the bar that shows how full something is. */
export interface Piece {
  readonly key: string;
  /** The name of a volume, or a word of this system. */
  readonly name: string;
  readonly word?: Message;
  readonly bytes: number;
  readonly hue: SemanticColorToken;
}

const HUES = [
  'hueBlue',
  'hueAmber',
  'hueGreen',
  'hueViolet',
  'hueRose',
  'hueTeal',
  'hueOrange',
  'hueCyan',
] as const satisfies readonly SemanticColorToken[];
export const hueAt = (at: number): SemanticColorToken => HUES[at % HUES.length] ?? 'hueBlue';

const word = (key: string, text: Message, bytes: number, hue: SemanticColorToken): Piece => ({
  key,
  name: text,
  word: text,
  bytes: Math.max(0, bytes),
  hue,
});

/**
 * What takes the room of a disk, a container or a volume. Volumes of one container share its room,
 * so the bar of a volume also has the others. The pieces add up to all of it.
 */
export function piecesOf({ disk, part, volume }: StorageFind): readonly Piece[] {
  if (volume) {
    const others = (part?.volumes ?? []).filter(({ id }) => id !== volume.id);
    if (volume.used === undefined && volume.free === undefined) return [];
    // Nobody tells which of the volumes takes how much, only what they take together.
    if (volume.used === undefined && part?.used !== undefined)
      return [
        word('all', 'Used by All Volumes', part.used, 'hueBlue'),
        word('free', 'Free', volume.free ?? volume.bytes - part.used, 'border'),
      ];
    const free = volume.free ?? volume.bytes - (volume.used ?? 0);
    const used = volume.used ?? 0;
    const rest = volume.bytes - free - used;
    return [
      word('used', 'Used', used, 'hueBlue'),
      ...(others.length > 0 && rest > 0
        ? [word('others', 'Other Volumes', rest, 'textMuted')]
        : []),
      word('free', 'Free', free, 'border'),
    ];
  }
  const parts = part ? [part] : disk.parts;
  const all = part?.bytes ?? disk.bytes;
  const known = parts.flatMap(({ id, name, bytes, volumes, inner }, at): readonly Piece[] => {
    if (!part) return [{ key: id, name, bytes, hue: inner ? 'textMuted' : hueAt(at) }];
    if (part.used !== undefined && volumes.some(({ used }) => used === undefined))
      return [word('all', 'Used by All Volumes', part.used, 'hueBlue')];
    return volumes.flatMap((one, nth) =>
      one.used === undefined
        ? []
        : [{ key: one.id, name: one.name, bytes: one.used, hue: hueAt(nth) }],
    );
  });
  const rest = all - known.reduce((sum, { bytes }) => sum + bytes, 0);
  return rest > 0 ? [...known, word('free', 'Free', rest, 'border')] : known;
}
