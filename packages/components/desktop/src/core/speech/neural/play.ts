/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Makes one piece after another be heard, without a gap between them. */
export interface Playing {
  /** Seconds that are still to be heard. */
  readonly ahead: () => number;
  readonly add: (samples: Float32Array) => void;
  /** Settles when all is heard, or with `false` when it was stopped before. */
  readonly end: () => Promise<boolean>;
  readonly stop: () => void;
}
export interface Sounding {
  /** From 0 to 1. */
  readonly volume: number;
  /** How much faster than recorded, which is also so much higher. */
  readonly pitch: number;
}
export type Play = (rate: number, how: Sounding) => Playing;

/** An output that nobody uses is let go after this. */
const REST_MS = 3000;

/** Plays through the `AudioContext` of the page, or the one that takes its place on Linux. */
export function playAloud(): Play {
  let context: AudioContext | undefined;
  let rest: ReturnType<typeof setTimeout> | undefined;
  return (rate, { volume, pitch }) => {
    clearTimeout(rest);
    context ??= new AudioContext();
    const { currentTime } = context;
    const on = context;
    const resumed = on.resume();
    const gain = on.createGain();
    gain.gain.value = volume;
    gain.connect(on.destination);
    const all = new Set<AudioBufferSourceNode>();
    let settle: (heard: boolean) => void = () => undefined;
    let fail: (error: unknown) => void = () => undefined;
    const done = new Promise<boolean>((resolve, reject) => {
      settle = resolve;
      fail = reject;
    });
    // Whoever waits for the end hears of it; nobody may be waiting yet.
    done.catch(() => undefined);
    let next = currentTime + 0.03;
    let whole = false;
    let over = false;
    const finish = (heard: boolean): void => {
      if (over) return;
      over = true;
      gain.disconnect();
      rest = setTimeout(() => void on.suspend().catch(() => undefined), REST_MS);
      settle(heard);
    };
    resumed.catch(fail);
    return {
      ahead: () => Math.max(0, next - on.currentTime),
      add: (samples) => {
        if (over || samples.length === 0) return;
        const buffer = on.createBuffer(1, samples.length, rate);
        buffer.getChannelData(0).set(samples);
        const source = on.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = pitch;
        source.connect(gain);
        all.add(source);
        source.addEventListener('ended', () => {
          all.delete(source);
          if (whole && all.size === 0) finish(true);
        });
        next = Math.max(next, on.currentTime + 0.01);
        source.start(next);
        next += samples.length / rate / pitch;
      },
      end: () => {
        whole = true;
        if (all.size === 0) finish(true);
        return done;
      },
      stop: () => {
        for (const source of all) source.stop();
        finish(false);
      },
    };
  };
}
