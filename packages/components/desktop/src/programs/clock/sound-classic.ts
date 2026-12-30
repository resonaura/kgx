/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { outputFor } from '../../audio/engine.js';
import type { ClockClassicSoundId } from './types.js';

interface ClassicPresetMeta {
  readonly loopIntervalMs: number;
  readonly previewDurationMs: number;
}

export const CLASSIC_PRESETS: Readonly<Record<ClockClassicSoundId, ClassicPresetMeta>> = {
  'classic-bell': { loopIntervalMs: 1_850, previewDurationMs: 1_650 },
  'digital-beep': { loopIntervalMs: 1_150, previewDurationMs: 1_900 },
  quartz: { loopIntervalMs: 1_350, previewDurationMs: 1_850 },
  'retro-watch': { loopIntervalMs: 1_100, previewDurationMs: 1_750 },
  buzzer: { loopIntervalMs: 1_450, previewDurationMs: 1_700 },
  'desk-tone': { loopIntervalMs: 1_300, previewDurationMs: 1_750 },
};

/** Dry piezo beep pulse (band-limited square wave simulating a vintage bedside speaker, zero reverb). */
function triggerPiezoBeep(
  ctx: AudioContext,
  dest: AudioNode,
  start: number,
  dur: number,
  freq: number,
  gain = 0.22,
): void {
  const osc = ctx.createOscillator();
  const hp = ctx.createBiquadFilter();
  const lp = ctx.createBiquadFilter();
  const env = ctx.createGain();

  osc.type = 'square';
  osc.frequency.setValueAtTime(freq, start);

  hp.type = 'highpass';
  hp.frequency.setValueAtTime(900, start);
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(6400, start);

  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(gain, start + 0.004);
  env.gain.setValueAtTime(gain, start + Math.max(0.008, dur - 0.006));
  env.gain.linearRampToValueAtTime(0.0001, start + dur);

  osc.connect(hp).connect(lp).connect(env).connect(dest);
  osc.start(start);
  osc.stop(start + dur + 0.015);
}

/** Dry mechanical brass twin-bell hammer strike (zero reverb). */
function triggerBellStrike(
  ctx: AudioContext,
  dest: AudioNode,
  start: number,
  altBell: boolean,
  gain = 0.14,
): void {
  const base = altBell ? 2460 : 2340;
  const partials: readonly (readonly [number, number, number])[] = [
    [1.0, 1.0, 0.095],
    [1.59, 0.65, 0.07],
    [2.36, 0.42, 0.05],
    [3.04, 0.22, 0.032],
  ];
  for (const [ratio, amp, decay] of partials) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base * ratio, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(gain * amp, start + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    osc.connect(g).connect(dest);
    osc.start(start);
    osc.stop(start + decay + 0.01);
  }
}

/** Dry vintage electric mains bedside buzzer (120/240/360Hz raspy pulse, zero reverb). */
function triggerElectricBuzzer(
  ctx: AudioContext,
  dest: AudioNode,
  start: number,
  dur: number,
  gain = 0.22,
): void {
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(780, start);
  bp.Q.setValueAtTime(1.1, start);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(gain, start + 0.008);
  env.gain.setValueAtTime(gain, start + Math.max(0.02, dur - 0.014));
  env.gain.linearRampToValueAtTime(0.0001, start + dur);

  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = 'sawtooth';
  osc2.type = 'square';
  osc1.frequency.setValueAtTime(120, start);
  osc2.frequency.setValueAtTime(240, start);

  const g2 = ctx.createGain();
  g2.gain.value = 0.55;
  osc1.connect(bp);
  osc2.connect(g2).connect(bp);
  bp.connect(env).connect(dest);

  osc1.start(start);
  osc2.start(start);
  osc1.stop(start + dur + 0.015);
  osc2.stop(start + dur + 0.015);
}

/** Dry dual-tone desk/telephone clock alert pulse (zero reverb). */
function triggerDeskPulse(
  ctx: AudioContext,
  dest: AudioNode,
  start: number,
  dur: number,
  freq: number,
  gain = 0.22,
): void {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(3400, start);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(gain, start + 0.005);
  env.gain.setValueAtTime(gain, start + Math.max(0.01, dur - 0.008));
  env.gain.linearRampToValueAtTime(0.0001, start + dur);

  const oscA = ctx.createOscillator();
  const oscB = ctx.createOscillator();
  oscA.type = 'triangle';
  oscB.type = 'square';
  oscA.frequency.setValueAtTime(freq, start);
  oscB.frequency.setValueAtTime(freq, start);

  const gB = ctx.createGain();
  gB.gain.value = 0.3;
  oscA.connect(lp);
  oscB.connect(gB).connect(lp);
  lp.connect(env).connect(dest);

  oscA.start(start);
  oscB.start(start);
  oscA.stop(start + dur + 0.015);
  oscB.stop(start + dur + 0.015);
}

function scheduleClassicBurst(
  ctx: AudioContext,
  dest: AudioNode,
  sound: ClockClassicSoundId,
  t0: number,
  preview: boolean,
): void {
  switch (sound) {
    case 'classic-bell': {
      const bursts = preview ? [0, 0.78] : [0, 0.8];
      for (const offset of bursts) {
        for (let i = 0; i < 9; i++) {
          triggerBellStrike(ctx, dest, t0 + offset + i * 0.06, i % 2 === 1, 0.16);
        }
      }
      return;
    }
    case 'digital-beep': {
      const bursts = preview ? [0, 0.95] : [0];
      for (const offset of bursts) {
        for (let i = 0; i < 4; i++) {
          triggerPiezoBeep(ctx, dest, t0 + offset + i * 0.13, 0.068, 2048, 0.2);
        }
      }
      return;
    }
    case 'quartz': {
      const bursts = preview ? [0, 0.82] : [0, 0.65];
      for (const offset of bursts) {
        for (let i = 0; i < 3; i++) {
          triggerPiezoBeep(ctx, dest, t0 + offset + i * 0.105, 0.056, 2730, 0.19);
        }
      }
      return;
    }
    case 'retro-watch': {
      const bursts = preview ? [0, 0.56, 1.12] : [0, 0.52];
      for (const offset of bursts) {
        triggerPiezoBeep(ctx, dest, t0 + offset, 0.052, 4096, 0.16);
        triggerPiezoBeep(ctx, dest, t0 + offset + 0.095, 0.052, 4096, 0.16);
      }
      return;
    }
    case 'buzzer': {
      const bursts = preview ? [0, 0.72] : [0, 0.68];
      for (const offset of bursts) {
        triggerElectricBuzzer(ctx, dest, t0 + offset, 0.44, 0.24);
      }
      return;
    }
    case 'desk-tone': {
      const bursts = preview ? [0, 0.86] : [0];
      for (const offset of bursts) {
        triggerDeskPulse(ctx, dest, t0 + offset, 0.12, 880, 0.22);
        triggerDeskPulse(ctx, dest, t0 + offset + 0.145, 0.12, 1100, 0.22);
        triggerDeskPulse(ctx, dest, t0 + offset + 0.29, 0.12, 880, 0.22);
        triggerDeskPulse(ctx, dest, t0 + offset + 0.435, 0.16, 1100, 0.22);
      }
    }
  }
}

/** Dry, zero-reverb retro/mechanical alarm engine with smooth envelope fade-in & fade-out. */
export class ClockClassicEngine {
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;

  private ensureDryBus(ctx: AudioContext): AudioNode {
    if (!this.masterGain) {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 10;
      comp.ratio.value = 6;
      comp.attack.value = 0.002;
      comp.release.value = 0.08;
      const gain = ctx.createGain();
      comp.connect(gain).connect(outputFor(ctx, 'clock'));
      this.limiter = comp;
      this.masterGain = gain;
    }
    return this.limiter!;
  }

  playPhrase(
    ctx: AudioContext,
    sound: ClockClassicSoundId,
    targetVolume = 1,
    fadeInSec = 0.22,
    preview = false,
  ): number {
    const dest = this.ensureDryBus(ctx);
    const meta = CLASSIC_PRESETS[sound] ?? CLASSIC_PRESETS['digital-beep'];
    const now = ctx.currentTime;
    const gain = this.masterGain!;

    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(targetVolume, now + Math.max(0.04, fadeInSec));
    if (preview) {
      const endSec = meta.previewDurationMs / 1000;
      gain.gain.setValueAtTime(targetVolume, now + Math.max(fadeInSec, endSec - 0.35));
      gain.gain.linearRampToValueAtTime(0.0001, now + endSec);
    }

    scheduleClassicBurst(ctx, dest, sound, now + 0.02, preview);
    return preview ? meta.previewDurationMs : meta.loopIntervalMs;
  }

  fadeOut(ctx: AudioContext | null, fadeOutSec = 0.22): void {
    if (!this.masterGain || !ctx) return;
    const now = ctx.currentTime;
    try {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.linearRampToValueAtTime(0.0001, now + fadeOutSec);
    } catch {
      // Ignore closed AudioContext timing calls.
    }
  }

  dispose(): void {
    try {
      this.masterGain?.disconnect();
      this.limiter?.disconnect();
    } catch {
      // Ignore already disconnected nodes.
    }
    this.masterGain = null;
    this.limiter = null;
  }
}
