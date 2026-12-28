/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { applySkinTone, EMOJI_ITEMS, resolveWebAssetUrl, SKIN_TONES } from '@kgx/ui';

/** Where the large pictures of the emoji are, see `tooling/fonts/build-emoji-art.ts`. */
let folder: string | undefined;
/** A system without a web server says in which folder it keeps the pictures. */
export const keepEmojiArtIn = (path: string): void => {
  folder = path;
};

const nameOf = (text: string): string =>
  Array.from(text, (char) => (char.codePointAt(0) ?? 0).toString(16))
    .filter((code) => code !== 'fe0f')
    .join('-');

export const SUGGESTED = '🌸 🦊 🐱 🐧 🌙 🍋 🌊 🚀 🌿 🐻 🌈 🏔️'.split(' ');

let drawn: ReadonlySet<string> | undefined;

/** An emoji in its colours, of white glass, or of dark glass. */
export type EmojiLook = 'colour' | 'clear' | 'smoke';

/**
 * The picture of an emoji: in its colours, or of glass to lie on a colour.
 * An emoji that the picker does not have has none, and is written as text.
 */
export function emojiArt(text: string, look: EmojiLook): string | undefined {
  drawn ??= new Set(
    EMOJI_ITEMS.flatMap((item) => SKIN_TONES.map(({ id }) => nameOf(applySkinTone(item, id)))),
  );
  const name = nameOf(text);
  if (!drawn.has(name)) return undefined;
  const file = `${name}${look === 'colour' ? '' : `-${look}`}.webp`;
  return folder === undefined ? resolveWebAssetUrl(`/emoji/${file}`) : `${folder}/${file}`;
}
