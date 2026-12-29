/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Sound of one channel. */
export interface Sound {
  readonly rate: number;
  readonly samples: Int16Array;
}

const HEAD = 44;
const letters = (view: DataView, at: number, text: string): void => {
  for (let index = 0; index < text.length; index += 1)
    view.setUint8(at + index, text.charCodeAt(index));
};
const lettersAt = (view: DataView, at: number): string =>
  String.fromCharCode(...[0, 1, 2, 3].map((index) => view.getUint8(at + index)));

export function encodeWav({ rate, samples }: Sound): Uint8Array {
  const bytes = new Uint8Array(HEAD + samples.length * 2);
  const view = new DataView(bytes.buffer);
  letters(view, 0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  letters(view, 8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  letters(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);
  bytes.set(new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength), HEAD);
  return bytes;
}

type Read = (view: DataView, at: number) => number;
const READERS: Readonly<Record<string, readonly [size: number, read: Read]>> = {
  '1:8': [1, (view, at) => (view.getUint8(at) - 128) * 256],
  '1:16': [2, (view, at) => view.getInt16(at, true)],
  '1:24': [3, (view, at) => view.getInt16(at + 1, true)],
  '1:32': [4, (view, at) => view.getInt16(at + 2, true)],
  '3:32': [4, (view, at) => view.getFloat32(at, true) * 32767],
};

/** Reads a WAV of any usual kind, its channels put together; null where it is none. */
export function decodeWav(bytes: Uint8Array): Sound | null {
  if (bytes.length < 12) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (lettersAt(view, 0) !== 'RIFF' || lettersAt(view, 8) !== 'WAVE') return null;
  let form: { kind: number; channels: number; rate: number; bits: number } | null = null;
  for (let at = 12; at + 8 <= bytes.length;) {
    const name = lettersAt(view, at);
    const length = view.getUint32(at + 4, true);
    const from = at + 8;
    if (name === 'fmt ' && from + 16 <= bytes.length) {
      const kind = view.getUint16(from, true);
      form = {
        // The long form says the kind later.
        kind: kind === 0xfffe && from + 26 <= bytes.length ? view.getUint16(from + 24, true) : kind,
        channels: view.getUint16(from + 2, true),
        rate: view.getUint32(from + 4, true),
        bits: view.getUint16(from + 14, true),
      };
    } else if (name === 'data' && form) {
      const [size, read] = READERS[`${form.kind}:${form.bits}`] ?? [];
      const { channels, rate } = form;
      if (!size || !read || channels < 1 || rate < 1) return null;
      const whole = Math.min(length, bytes.length - from);
      const samples = new Int16Array(Math.floor(whole / (size * channels)));
      for (let index = 0; index < samples.length; index += 1) {
        let sum = 0;
        for (let channel = 0; channel < channels; channel += 1)
          sum += read(view, from + (index * channels + channel) * size);
        samples[index] = Math.max(-32768, Math.min(32767, Math.round(sum / channels)));
      }
      return { rate, samples };
    }
    at = from + length + (length & 1);
  }
  return null;
}

/** The same sound at another rate, by straight lines between what is there. */
export function atRate({ rate, samples }: Sound, wanted: number): Sound {
  if (rate === wanted) return { rate, samples };
  const step = rate / wanted;
  const out = new Int16Array(Math.floor(samples.length / step));
  for (let index = 0; index < out.length; index += 1) {
    const at = index * step;
    const left = Math.floor(at);
    const from = samples[left] ?? 0;
    out[index] = from + ((samples[left + 1] ?? from) - from) * (at - left);
  }
  return { rate: wanted, samples: out };
}
