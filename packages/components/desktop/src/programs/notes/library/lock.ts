/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Block } from '../text/types.js';
import { readBlocks } from './read.js';
import type { Note, Sealed } from './types.js';

const ROUNDS = 310_000;

const toText = (bytes: Uint8Array): string => {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
};
const toBytes = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

async function keyOf(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const secret = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password.normalize('NFKC')),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS },
    secret,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Whether this system can lock notes: a page needs a secure address for it. */
export const canLock = (): boolean => globalThis.crypto?.subtle !== undefined;

/** Makes the text of a note unreadable without the password. */
export async function seal(blocks: readonly Block[], password: string): Promise<Sealed> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const text = new TextEncoder().encode(JSON.stringify(blocks));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await keyOf(password, salt),
    text,
  );
  return { salt: toText(salt), iv: toText(iv), text: toText(new Uint8Array(sealed)) };
}

/** The text of a locked note; `null` where the password is not the right one. */
export async function unseal(note: Note, password: string): Promise<readonly Block[] | null> {
  if (!note.sealed) return note.blocks;
  const { salt, iv, text } = note.sealed;
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toBytes(iv) },
      await keyOf(password, toBytes(salt)),
      toBytes(text),
    );
    return readBlocks(JSON.parse(new TextDecoder().decode(plain)));
  } catch (error) {
    // The cipher says so when the key is not the one that sealed the text.
    if (error instanceof DOMException && error.name === 'OperationError') return null;
    throw error;
  }
}
