/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { bytesToDataUrl } from '../../programs/media/types.js';

const MOST = 12_000_000;
/**
 * A picture from elsewhere. The page has no relay, so its server sees the address of the browser;
 * it gets no cookies, and is not told where the picture is shown.
 */
export async function pictureOnPage(url: string): Promise<string | null> {
  if (!/^https:/i.test(url)) return null;
  const answer = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(12_000),
  });
  const type = answer.headers.get('content-type') ?? '';
  if (!answer.ok || !type.startsWith('image/')) return null;
  const bytes = new Uint8Array(await answer.arrayBuffer());
  return bytes.length > MOST ? null : bytesToDataUrl(bytes, type);
}

const NOTES = { sent: [392, 587.3, 880], new: [659.3, 987.8] } as const;
/** Short notes after each other: up and away for a letter that goes, two bells for one that comes. */
export function soundOnPage(what: keyof typeof NOTES): void {
  const context = new AudioContext();
  const start = context.currentTime + 0.02;
  const step = what === 'sent' ? 0.07 : 0.13;
  const last = NOTES[what].length - 1;
  for (const [at, pitch] of NOTES[what].entries()) {
    const tone = context.createOscillator();
    const volume = context.createGain();
    const begin = start + at * step;
    const end = begin + (what === 'sent' ? 0.22 : 0.6);
    tone.type = 'sine';
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0, begin);
    volume.gain.linearRampToValueAtTime(0.09, begin + 0.012);
    volume.gain.exponentialRampToValueAtTime(0.0001, end);
    tone.connect(volume).connect(context.destination);
    tone.start(begin);
    tone.stop(end);
    if (at === last) tone.addEventListener('ended', () => void context.close());
  }
}
