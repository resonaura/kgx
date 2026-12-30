/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { outputFor } from '../../audio/engine.js';
import type { ClockChimeSoundId } from './types.js';

interface SynthVoiceSpec {
  readonly delay: number;
  readonly freq: number;
  readonly duration: number;
  readonly gain: number;
  readonly pan?: number;
  readonly timbre: 'marimba' | 'siren' | 'bell' | 'chime' | 'spark' | 'harp' | 'kalimba' | 'pad';
}

interface ChimePreset {
  readonly springSend: number;
  readonly plateSend: number;
  readonly delaySend: number;
  readonly loopIntervalMs: number;
  readonly notes: readonly SynthVoiceSpec[];
}

/** Eight studio-crafted Web Audio synth tones with metallic spring tank reverb, plate shimmer, and stereo space. */
export const CHIME_PRESETS: Readonly<Record<ClockChimeSoundId, ChimePreset>> = {
  citrus: {
    springSend: 0.42,
    plateSend: 0.28,
    delaySend: 0.14,
    loopIntervalMs: 2_350,
    notes: [
      { delay: 0.0, freq: 523.25, duration: 0.55, gain: 0.24, pan: -0.25, timbre: 'marimba' },
      { delay: 0.14, freq: 659.25, duration: 0.55, gain: 0.23, pan: -0.08, timbre: 'marimba' },
      { delay: 0.28, freq: 783.99, duration: 0.65, gain: 0.24, pan: 0.1, timbre: 'marimba' },
      { delay: 0.42, freq: 987.77, duration: 0.72, gain: 0.2, pan: 0.26, timbre: 'marimba' },
      { delay: 0.58, freq: 1046.5, duration: 1.05, gain: 0.24, pan: 0.0, timbre: 'bell' },
    ],
  },
  siren: {
    springSend: 0.62,
    plateSend: 0.14,
    delaySend: 0.2,
    loopIntervalMs: 1_900,
    notes: [
      { delay: 0.0, freq: 783.99, duration: 0.26, gain: 0.24, pan: -0.18, timbre: 'siren' },
      { delay: 0.24, freq: 1046.5, duration: 0.26, gain: 0.25, pan: 0.18, timbre: 'siren' },
      { delay: 0.52, freq: 783.99, duration: 0.26, gain: 0.24, pan: -0.14, timbre: 'siren' },
      { delay: 0.76, freq: 1046.5, duration: 0.36, gain: 0.25, pan: 0.14, timbre: 'siren' },
    ],
  },
  lantern: {
    springSend: 0.56,
    plateSend: 0.34,
    delaySend: 0.1,
    loopIntervalMs: 2_600,
    notes: [
      { delay: 0.0, freq: 349.23, duration: 0.95, gain: 0.22, pan: -0.22, timbre: 'bell' },
      { delay: 0.02, freq: 523.25, duration: 0.9, gain: 0.2, pan: 0.22, timbre: 'bell' },
      { delay: 0.62, freq: 261.63, duration: 1.15, gain: 0.22, pan: -0.18, timbre: 'bell' },
      { delay: 0.64, freq: 392.0, duration: 1.1, gain: 0.19, pan: 0.18, timbre: 'bell' },
    ],
  },
  furin: {
    springSend: 0.16,
    plateSend: 0.66,
    delaySend: 0.22,
    loopIntervalMs: 2_650,
    notes: [
      { delay: 0.0, freq: 659.25, duration: 0.95, gain: 0.2, pan: -0.45, timbre: 'chime' },
      { delay: 0.19, freq: 783.99, duration: 1.0, gain: 0.19, pan: -0.15, timbre: 'chime' },
      { delay: 0.38, freq: 987.77, duration: 1.1, gain: 0.2, pan: 0.15, timbre: 'chime' },
      { delay: 0.57, freq: 1318.51, duration: 1.35, gain: 0.19, pan: 0.45, timbre: 'chime' },
      { delay: 0.82, freq: 1567.98, duration: 1.25, gain: 0.14, pan: 0.0, timbre: 'chime' },
    ],
  },
  spark: {
    springSend: 0.52,
    plateSend: 0.14,
    delaySend: 0.3,
    loopIntervalMs: 2_100,
    notes: [
      { delay: 0.0, freq: 587.33, duration: 0.18, gain: 0.22, pan: -0.32, timbre: 'spark' },
      { delay: 0.13, freq: 880.0, duration: 0.18, gain: 0.22, pan: 0.32, timbre: 'spark' },
      { delay: 0.26, freq: 1174.66, duration: 0.22, gain: 0.21, pan: -0.18, timbre: 'spark' },
      { delay: 0.4, freq: 1318.51, duration: 0.24, gain: 0.2, pan: 0.2, timbre: 'spark' },
      { delay: 0.56, freq: 783.99, duration: 0.42, gain: 0.22, pan: 0.0, timbre: 'spark' },
    ],
  },
  stardust: {
    springSend: 0.2,
    plateSend: 0.62,
    delaySend: 0.38,
    loopIntervalMs: 2_600,
    notes: [
      { delay: 0.0, freq: 783.99, duration: 0.65, gain: 0.19, pan: -0.5, timbre: 'harp' },
      { delay: 0.15, freq: 987.77, duration: 0.65, gain: 0.18, pan: -0.22, timbre: 'harp' },
      { delay: 0.3, freq: 1174.66, duration: 0.7, gain: 0.19, pan: 0.06, timbre: 'harp' },
      { delay: 0.46, freq: 1479.98, duration: 0.85, gain: 0.17, pan: 0.34, timbre: 'harp' },
      { delay: 0.64, freq: 1567.98, duration: 1.15, gain: 0.18, pan: 0.5, timbre: 'harp' },
    ],
  },
  dewdrop: {
    springSend: 0.48,
    plateSend: 0.34,
    delaySend: 0.2,
    loopIntervalMs: 2_550,
    notes: [
      { delay: 0.0, freq: 440.0, duration: 0.65, gain: 0.24, pan: -0.28, timbre: 'kalimba' },
      { delay: 0.19, freq: 554.37, duration: 0.65, gain: 0.22, pan: -0.06, timbre: 'kalimba' },
      { delay: 0.38, freq: 659.25, duration: 0.72, gain: 0.23, pan: 0.18, timbre: 'kalimba' },
      { delay: 0.58, freq: 987.77, duration: 0.95, gain: 0.2, pan: 0.3, timbre: 'kalimba' },
      { delay: 0.76, freq: 880.0, duration: 1.1, gain: 0.21, pan: 0.0, timbre: 'kalimba' },
    ],
  },
  velvet: {
    springSend: 0.32,
    plateSend: 0.58,
    delaySend: 0.16,
    loopIntervalMs: 2_900,
    notes: [
      { delay: 0.0, freq: 392.0, duration: 1.55, gain: 0.16, pan: -0.35, timbre: 'pad' },
      { delay: 0.12, freq: 493.88, duration: 1.48, gain: 0.15, pan: 0.0, timbre: 'pad' },
      { delay: 0.24, freq: 587.33, duration: 1.42, gain: 0.16, pan: 0.35, timbre: 'pad' },
      { delay: 0.42, freq: 739.99, duration: 1.35, gain: 0.13, pan: 0.15, timbre: 'pad' },
    ],
  },
};

function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Procedural metallic spring-tank reverb IR (dispersive drip chirps + fluttered tank body). */
function createSpringReverbIR(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.floor(sr * 1.55);
  const buffer = ctx.createBuffer(2, length, sr);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    const rand = mulberry32(ch === 0 ? 0x51a7f3 : 0x9b2d41);
    const tapTimesMs = ch === 0 ? [15, 29, 44, 62, 83, 108] : [18, 33, 49, 68, 91, 117];

    for (let k = 0; k < tapTimesMs.length; k++) {
      const start = Math.floor((tapTimesMs[k]! / 1000) * sr);
      const chirpLen = Math.floor(0.028 * sr);
      const amp = 0.42 * Math.pow(0.76, k);
      const fStart = 3100 - k * 210;
      const fEnd = 420 + k * 45;
      for (let i = 0; i < chirpLen && start + i < length; i++) {
        const u = i / chirpLen;
        const freq = fStart * Math.pow(fEnd / fStart, u);
        const env = Math.sin(Math.PI * u) * Math.exp(-u * 2.6);
        out[start + i] = out[start + i]! + Math.sin(2 * Math.PI * freq * (i / sr)) * amp * env;
      }
    }

    let lp = 0;
    let hp = 0;
    let prevIn = 0;
    const flutterHz = ch === 0 ? 11.4 : 12.1;
    const resHz = ch === 0 ? 1480 : 1620;
    for (let i = 0; i < length; i++) {
      const t = i / sr;
      const decay = Math.exp(-t * 3.15);
      const flutter = 0.72 + 0.28 * Math.sin(2 * Math.PI * flutterHz * t);
      const raw =
        ((rand() * 2 - 1) * 0.55 +
          Math.sin(2 * Math.PI * resHz * t + 0.9 * Math.sin(2 * Math.PI * 190 * t)) * 0.14) *
        decay *
        flutter;
      lp += 0.34 * (raw - lp);
      hp = 0.972 * (hp + lp - prevIn);
      prevIn = lp;
      out[i] = Math.max(-1, Math.min(1, out[i]! * 0.55 + hp * 0.65));
    }
  }
  return buffer;
}

/** Procedural velvety stereo plate reverb IR for bells, wind chimes, and pads. */
function createPlateReverbIR(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.floor(sr * 2.05);
  const buffer = ctx.createBuffer(2, length, sr);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    const rand = mulberry32(ch === 0 ? 0x2c8e11 : 0x7f4a99);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sr;
      const cutoff = Math.max(0.08, 0.52 * Math.exp(-t * 1.1));
      lp += cutoff * (rand() * 2 - 1 - lp);
      out[i] = lp * Math.min(1, t / 0.018) * Math.exp(-t * 2.35) * 0.78;
    }
  }
  return buffer;
}

interface SynthBus {
  readonly input: GainNode;
  readonly springSend: GainNode;
  readonly plateSend: GainNode;
  readonly delaySend: GainNode;
  readonly masterGain: GainNode;
  readonly cleanup: () => void;
}

function buildSynthBus(ctx: AudioContext): SynthBus {
  const input = ctx.createGain();
  const dry = ctx.createGain();
  dry.gain.value = 0.92;

  const springSend = ctx.createGain();
  const springConv = ctx.createConvolver();
  springConv.buffer = createSpringReverbIR(ctx);
  const springTone = ctx.createBiquadFilter();
  springTone.type = 'peaking';
  springTone.frequency.value = 1650;
  springTone.Q.value = 1.4;
  springTone.gain.value = 3.2;

  const plateSend = ctx.createGain();
  const plateConv = ctx.createConvolver();
  plateConv.buffer = createPlateReverbIR(ctx);
  const plateLp = ctx.createBiquadFilter();
  plateLp.type = 'lowpass';
  plateLp.frequency.value = 5800;

  const delaySend = ctx.createGain();
  const delayL = ctx.createDelay(1.0);
  const delayR = ctx.createDelay(1.0);
  delayL.delayTime.value = 0.21;
  delayR.delayTime.value = 0.315;
  const fbL = ctx.createGain();
  const fbR = ctx.createGain();
  fbL.gain.value = 0.3;
  fbR.gain.value = 0.28;
  const delayLp = ctx.createBiquadFilter();
  delayLp.type = 'lowpass';
  delayLp.frequency.value = 3400;

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 16;
  comp.ratio.value = 4;
  comp.attack.value = 0.005;
  comp.release.value = 0.16;

  const masterGain = ctx.createGain();

  input.connect(dry).connect(comp);
  input.connect(springSend).connect(springConv).connect(springTone).connect(comp);
  input.connect(plateSend).connect(plateConv).connect(plateLp).connect(comp);
  input.connect(delaySend).connect(delayLp).connect(delayL);
  delayL.connect(fbL).connect(delayR);
  delayR.connect(fbR).connect(delayL);
  delayL.connect(comp);
  delayR.connect(comp);
  comp.connect(masterGain).connect(outputFor(ctx, 'clock'));

  return {
    input,
    springSend,
    plateSend,
    delaySend,
    masterGain,
    cleanup: () => {
      try {
        masterGain.disconnect();
        input.disconnect();
      } catch {
        // Ignore disconnected graph nodes.
      }
    },
  };
}

function triggerVoice(ctx: AudioContext, dest: AudioNode, spec: SynthVoiceSpec, t0: number): void {
  const start = t0 + spec.delay;
  const end = start + spec.duration;
  const outGain = ctx.createGain();
  const panNode = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
  if (panNode) {
    panNode.pan.setValueAtTime(spec.pan ?? 0, start);
    outGain.connect(panNode).connect(dest);
  } else {
    outGain.connect(dest);
  }

  const attack = spec.timbre === 'pad' ? 0.24 : spec.timbre === 'bell' ? 0.012 : 0.008;
  outGain.gain.setValueAtTime(0.0001, start);
  outGain.gain.linearRampToValueAtTime(spec.gain, start + attack);
  outGain.gain.exponentialRampToValueAtTime(0.0001, end);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.connect(outGain);

  if (spec.timbre === 'marimba' || spec.timbre === 'kalimba') {
    const modRatio = spec.timbre === 'kalimba' ? 3.0 : 4.0;
    const modIndex = spec.freq * (spec.timbre === 'kalimba' ? 1.45 : 1.1);
    filter.frequency.setValueAtTime(spec.freq * 5.5, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, spec.freq * 1.6), end);
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    car.frequency.setValueAtTime(spec.freq, start);
    mod.frequency.setValueAtTime(spec.freq * modRatio, start);
    modGain.gain.setValueAtTime(modIndex, start);
    modGain.gain.exponentialRampToValueAtTime(0.01, start + Math.min(0.14, spec.duration * 0.35));
    mod.connect(modGain).connect(car.frequency);
    car.connect(filter);
    car.start(start);
    mod.start(start);
    car.stop(end + 0.04);
    mod.stop(end + 0.04);
    return;
  }

  if (spec.timbre === 'chime' || spec.timbre === 'bell') {
    const partials =
      spec.timbre === 'chime'
        ? [
            [1.0, 1.0, 1.0],
            [2.0, 0.42, 0.72],
            [2.756, 0.26, 0.48],
            [4.07, 0.14, 0.3],
          ]
        : [
            [1.0, 1.0, 1.0],
            [2.0, 0.36, 0.65],
            [3.0, 0.16, 0.4],
          ];
    filter.frequency.setValueAtTime(6800, start);
    for (const [ratio, amp, decay] of partials) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.frequency.setValueAtTime(spec.freq * ratio!, start);
      g.gain.setValueAtTime(amp!, start);
      g.gain.exponentialRampToValueAtTime(0.0001, start + spec.duration * decay!);
      osc.connect(g).connect(filter);
      osc.start(start);
      osc.stop(end + 0.05);
    }
    return;
  }

  if (spec.timbre === 'siren' || spec.timbre === 'spark') {
    filter.Q.setValueAtTime(spec.timbre === 'spark' ? 5.2 : 3.2, start);
    filter.frequency.setValueAtTime(spec.freq * 5.2, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(520, spec.freq * 1.4), end);
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = spec.timbre === 'spark' ? 'sawtooth' : 'triangle';
    oscB.type = 'sine';
    if (spec.timbre === 'siren') {
      oscA.frequency.setValueAtTime(spec.freq * 0.96, start);
      oscA.frequency.exponentialRampToValueAtTime(spec.freq * 1.02, start + spec.duration * 0.45);
      oscA.frequency.exponentialRampToValueAtTime(spec.freq, end);
    } else {
      oscA.frequency.setValueAtTime(spec.freq * 1.015, start);
      oscA.frequency.exponentialRampToValueAtTime(spec.freq, start + 0.025);
    }
    oscB.frequency.setValueAtTime(spec.freq * 0.5, start);
    const mixB = ctx.createGain();
    mixB.gain.value = spec.timbre === 'spark' ? 0.32 : 0.24;
    oscA.connect(filter);
    oscB.connect(mixB).connect(filter);
    oscA.start(start);
    oscB.start(start);
    oscA.stop(end + 0.04);
    oscB.stop(end + 0.04);
    return;
  }

  filter.Q.setValueAtTime(spec.timbre === 'pad' ? 1.8 : 2.2, start);
  if (spec.timbre === 'pad') {
    filter.frequency.setValueAtTime(340, start);
    filter.frequency.exponentialRampToValueAtTime(2400, start + spec.duration * 0.45);
    filter.frequency.exponentialRampToValueAtTime(620, end);
  } else {
    filter.frequency.setValueAtTime(spec.freq * 4.5, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(600, spec.freq * 1.5), end);
  }
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = spec.timbre === 'pad' ? 'sawtooth' : 'triangle';
  osc2.type = 'sine';
  osc1.frequency.setValueAtTime(spec.freq * 0.997, start);
  osc2.frequency.setValueAtTime(spec.freq * (spec.timbre === 'harp' ? 2.0 : 1.003), start);
  const mix2 = ctx.createGain();
  mix2.gain.value = spec.timbre === 'harp' ? 0.28 : 0.65;
  osc1.connect(filter);
  osc2.connect(mix2).connect(filter);
  osc1.start(start);
  osc2.start(start);
  osc1.stop(end + 0.05);
  osc2.stop(end + 0.05);
}

/** Manages reusable Web Audio spring/plate/delay DSP graph for studio synth synthesis. */
export class ClockSynthEngine {
  private bus: SynthBus | null = null;

  private ensureBus(ctx: AudioContext): SynthBus {
    if (!this.bus) this.bus = buildSynthBus(ctx);
    return this.bus;
  }

  playPhrase(
    ctx: AudioContext,
    sound: ClockChimeSoundId,
    targetVolume = 1,
    fadeInSec = 0.18,
    fadeOutAtSec?: number,
  ): number {
    const preset = CHIME_PRESETS[sound] ?? CHIME_PRESETS.citrus;
    const bus = this.ensureBus(ctx);
    const now = ctx.currentTime;

    bus.springSend.gain.setTargetAtTime(preset.springSend, now, 0.02);
    bus.plateSend.gain.setTargetAtTime(preset.plateSend, now, 0.02);
    bus.delaySend.gain.setTargetAtTime(preset.delaySend, now, 0.02);

    bus.masterGain.gain.cancelScheduledValues(now);
    bus.masterGain.gain.setValueAtTime(0.0001, now);
    bus.masterGain.gain.linearRampToValueAtTime(targetVolume, now + Math.max(0.04, fadeInSec));
    if (fadeOutAtSec !== undefined && fadeOutAtSec > fadeInSec) {
      const tailEnd = fadeOutAtSec + 0.75;
      bus.masterGain.gain.setValueAtTime(targetVolume, now + fadeOutAtSec);
      bus.masterGain.gain.linearRampToValueAtTime(0.0001, now + tailEnd);
    }

    const t0 = now + 0.02;
    for (const note of preset.notes) triggerVoice(ctx, bus.input, note, t0);
    return preset.loopIntervalMs;
  }

  fadeOut(ctx: AudioContext | null, fadeOutSec = 0.28): void {
    if (!this.bus || !ctx) return;
    const now = ctx.currentTime;
    try {
      this.bus.masterGain.gain.cancelScheduledValues(now);
      this.bus.masterGain.gain.setValueAtTime(
        Math.max(0.0001, this.bus.masterGain.gain.value),
        now,
      );
      this.bus.masterGain.gain.linearRampToValueAtTime(0.0001, now + fadeOutSec);
    } catch {
      // Ignore closed AudioContext timing calls.
    }
  }

  dispose(): void {
    this.bus?.cleanup();
    this.bus = null;
  }
}
