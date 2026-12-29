/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { encodeMp3, hasMp3Rate } from './sound/mp3.js';
import { Tape } from './sound/tape.js';
import { atRate, decodeWav, encodeWav, type Sound } from './sound/wav.js';
import type { VoiceHost } from './host.js';
import type { VoiceSession } from './session.js';

export const FORMATS = ['m4a', 'mp3', 'wav'] as const;
export type Format = (typeof FORMATS)[number];

function code(host: VoiceHost, sound: Sound, format: Format, name: string): Promise<Uint8Array> {
  const { m4a, rest } = host;
  if (format === 'wav') return Promise.resolve(encodeWav(sound));
  if (format === 'm4a') {
    if (!m4a) throw new Error('AAC');
    return m4a(sound, name);
  }
  const { rate, samples } = hasMp3Rate(sound.rate) ? sound : atRate(sound, 48_000);
  return encodeMp3(samples, rate, { rest });
}

/** Makes a file of a recording, as it is listened to: clear when it is so enhanced. */
export async function exportRecording(
  session: VoiceSession,
  id: string,
  format: Format,
  name: string,
): Promise<void> {
  const { host, deck } = session;
  const recording = session.recording(id);
  session.set({ dialog: null, trouble: null, busy: 'Exporting…' });
  try {
    const bytes = recording && (await host.files.read(id));
    const kept = bytes && decodeWav(bytes);
    if (!recording || !kept)
      return session.set({
        busy: null,
        trouble: 'The sound of this recording is not there any more.',
      });
    const sound = recording.listening.enhance
      ? await deck.clean(new Tape(kept.rate, kept.samples))
      : kept;
    session.set({ busy: 'Exporting…' });
    const file = await code(host, sound, format, name);
    session.set({ busy: null });
    await host.save(`${name.replace(/[/\\:]/g, '-')}.${format}`, file);
  } catch (error) {
    session.failed(error);
  }
}
