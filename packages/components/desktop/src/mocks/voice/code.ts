/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { writeM4a } from '../../programs/voice/sound/m4a.js';
import { atRate, type Sound } from '../../programs/voice/sound/wav.js';

const CODEC = 'mp4a.40.2';
const BLOCK = 1024;
/** How to read AAC of low complexity with one channel at that rate. */
const USUAL = Uint8Array.of(0x11, 0x88);
/** What the coders of browsers put before the sound. */
const DELAY = 2112;

/** The rate that every coder of AAC knows; some know no 32 kHz. */
const RATE = 48_000;
const SETTINGS: AudioEncoderConfig = {
  codec: CODEC,
  sampleRate: RATE,
  numberOfChannels: 1,
  bitrate: 128_000,
};

/** Whether this browser makes AAC. */
export async function makesAac(): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined') return false;
  return (await AudioEncoder.isConfigSupported(SETTINGS)).supported === true;
}

const bytesOf = (source: AllowSharedBufferSource): Uint8Array =>
  ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice()
    : new Uint8Array(source).slice();

/** Makes an M4A with the coder of the browser. */
export async function m4aOnPage(sound: Sound, title: string): Promise<Uint8Array> {
  const { samples } = atRate(sound, RATE);
  const blocks: Uint8Array[] = [];
  let config: Uint8Array | null = null;
  let failed: unknown = null;
  const encoder = new AudioEncoder({
    output: (chunk, metadata) => {
      const description = metadata?.decoderConfig?.description;
      if (description) config = bytesOf(description);
      const block = new Uint8Array(chunk.byteLength);
      chunk.copyTo(block);
      blocks.push(block);
    },
    error: (error) => {
      failed = error;
    },
  });
  encoder.configure(SETTINGS);
  const step = BLOCK * 16;
  // The end is followed by silence, so that the coder lets go of all of the sound.
  for (let at = 0; at < samples.length + DELAY && failed === null; at += step) {
    const data = Float32Array.from(
      { length: step },
      (_, index) => (samples[at + index] ?? 0) / 32768,
    );
    const block = new AudioData({
      format: 'f32',
      sampleRate: RATE,
      numberOfFrames: step,
      numberOfChannels: 1,
      timestamp: Math.round((at / RATE) * 1_000_000),
      data,
    });
    encoder.encode(block);
    block.close();
    while (encoder.encodeQueueSize > 32) await new Promise((done) => setTimeout(done, 4));
  }
  if (failed === null) await encoder.flush();
  if (failed !== null) throw failed;
  encoder.close();
  return writeM4a(
    { rate: RATE, config: config ?? USUAL, blocks, delay: DELAY, length: samples.length },
    title,
  );
}

/** Reads any sound that the browser knows. */
export async function decodeOnPage(bytes: Uint8Array, rate: number): Promise<Sound> {
  const context = new OfflineAudioContext(1, 1, rate);
  const buffer = await context.decodeAudioData(new Uint8Array(bytes).buffer);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, at) =>
    buffer.getChannelData(at),
  );
  const samples = Int16Array.from({ length: buffer.length }, (_, at) => {
    const sum = channels.reduce((all, channel) => all + channel[at]!, 0) / channels.length;
    return Math.max(-1, Math.min(1, sum)) * 32767;
  });
  return { rate, samples };
}
