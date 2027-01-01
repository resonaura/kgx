/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { OutFile } from '../way.js';

export const AIR = '_airdrop._tcp';
/** Several kinds of things may come at once, and it may be asked who this is. */
export const FLAGS = String(0x08 | 0x80);
export const PLIST = 'application/octet-stream';
export const ARCHIVE = 'application/x-cpio';
/** What a device of Apple shows for this computer. */
export const MODEL = 'YuzuOS';
export const ABILITIES = Buffer.from('{"Version":1}');

const UTI: Readonly<Record<string, string>> = {
  'application/pdf': 'com.adobe.pdf',
  'application/zip': 'public.zip-archive',
  'audio/mpeg': 'public.mp3',
  'image/gif': 'com.compuserve.gif',
  'image/heic': 'public.heic',
  'image/jpeg': 'public.jpeg',
  'image/png': 'public.png',
  'text/html': 'public.html',
  'text/plain': 'public.plain-text',
  'video/mp4': 'public.mpeg-4',
  'video/quicktime': 'com.apple.quicktime-movie',
};

/** The kind of a file in the words of Apple. */
export function utiOf({ folder, type }: Pick<OutFile, 'folder' | 'type'>): string {
  if (folder) return 'public.folder';
  const own = UTI[type];
  if (own !== undefined) return own;
  const sort = type.split('/')[0];
  return sort === 'image' || sort === 'audio' || sort === 'text'
    ? `public.${sort}`
    : sort === 'video'
      ? 'public.movie'
      : 'public.data';
}
