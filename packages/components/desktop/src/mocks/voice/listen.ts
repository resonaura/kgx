/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MediaPrivacyPort } from '../../privacy/ports.js';
import type { Going, Listener } from '../../programs/voice/index.js';

/** Hands on what it hears in blocks of 2048. It runs beside the page, where nothing holds it up. */
const PROCESSOR = `
registerProcessor('yuzu-tape', class extends AudioWorkletProcessor {
  constructor() { super(); this.block = new Float32Array(2048); this.at = 0; }
  process([input]) {
    const channels = input.length;
    if (channels === 0) return true;
    for (let index = 0; index < input[0].length; index += 1) {
      let sum = 0;
      for (let channel = 0; channel < channels; channel += 1) sum += input[channel][index];
      this.block[this.at++] = sum / channels;
      if (this.at === this.block.length) {
        this.port.postMessage(this.block, [this.block.buffer]);
        this.block = new Float32Array(2048);
        this.at = 0;
      }
    }
    return true;
  }
});`;

/** Sound at one rate made of sound at another, block after block without a seam. */
export function resampler(from: number, to: number): (block: Float32Array) => Int16Array {
  const step = from / to;
  let place = 0;
  let last = 0;
  return (block) => {
    const out: number[] = [];
    // The place -1 is the last value of the block before.
    for (; place < block.length - 1; place += step) {
      const left = Math.floor(place);
      const one = left < 0 ? last : (block[left] ?? 0);
      const value = one + ((block[left + 1] ?? one) - one) * (place - left);
      out.push(Math.max(-1, Math.min(1, value)) * 32767);
    }
    place -= block.length;
    last = block.at(-1) ?? last;
    return Int16Array.from(out);
  };
}

/** The microphone of the browser. The shell is asked first, and shows that it is in use. */
export async function listenOnPage(
  rate: number,
  { heard, gone }: Listener,
  privacy: MediaPrivacyPort | undefined,
): Promise<Going | null> {
  const asked = await privacy?.startStream?.({
    kind: 'microphone',
    client: 'voice',
    appName: 'Voice Memos',
  });
  if (asked === null) return null;
  const free = (): void => {
    if (asked !== undefined) privacy?.stopSession(asked);
  };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (error) {
    free();
    if (error instanceof DOMException && error.name === 'NotAllowedError') return null;
    throw error;
  }
  const context = new AudioContext();
  const url = URL.createObjectURL(new Blob([PROCESSOR], { type: 'text/javascript' }));
  let ended = false;
  const stop = async (): Promise<void> => {
    if (ended) return;
    ended = true;
    unwatch?.();
    for (const track of stream.getTracks()) track.stop();
    free();
    await context.close();
  };
  // The person can take the microphone away from the bar of the screen.
  const unwatch = privacy?.subscribe(() => {
    if (ended || asked === undefined) return;
    if (!privacy.state().active.some(({ id }) => id === asked)) gone();
  });
  try {
    await context.audioWorklet.addModule(url);
    const node = new AudioWorkletNode(context, 'yuzu-tape', { numberOfOutputs: 0 });
    const convert = resampler(context.sampleRate, rate);
    node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      if (!ended) heard(convert(data));
    };
    context.createMediaStreamSource(stream).connect(node);
    await context.resume();
  } catch (error) {
    await stop();
    throw error;
  } finally {
    URL.revokeObjectURL(url);
  }
  for (const track of stream.getTracks())
    track.addEventListener('ended', () => {
      if (!ended) gone();
    });
  return { stop };
}
