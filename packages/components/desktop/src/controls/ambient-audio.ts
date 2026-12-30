/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { outputFor } from '../audio/engine.js';
import type { BackgroundSoundKind } from './types.js';

/**
 * Pure Web Audio ambient noise synthesizer powering macOS-style Background Sounds
 * (Rain, Ocean, Stream, Balanced Noise, Dark Noise) with smooth fade-in / fade-out envelopes.
 */
export class AmbientSoundEngine {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private lfo: OscillatorNode | null = null;
  private active = false;
  private kind: BackgroundSoundKind = 'rain';

  start(kind: BackgroundSoundKind): void {
    this.kind = kind;
    if (typeof AudioContext === 'undefined') return;
    this.stopImmediate();
    try {
      const ctx = new AudioContext();
      const sampleRate = ctx.sampleRate;
      const length = sampleRate * 4;
      const buffer = ctx.createBuffer(2, length, sampleRate);
      for (let ch = 0; ch < 2; ch += 1) {
        const data = buffer.getChannelData(ch);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        for (let i = 0; i < length; i += 1) {
          const white = Math.random() * 2 - 1;
          if (kind === 'dark-noise' || kind === 'ocean') {
            b0 = (b0 + 0.02 * white) / 1.02;
            data[i] = b0 * 2.4;
          } else {
            b0 = 0.997 * b0 + white * 0.029;
            b1 = 0.985 * b1 + white * 0.032;
            b2 = 0.95 * b2 + white * 0.048;
            data[i] = (b0 + b1 + b2 + white * 0.09) * 0.45;
          }
        }
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = kind === 'stream' ? 'bandpass' : 'lowpass';
      filter.frequency.value =
        kind === 'dark-noise'
          ? 340
          : kind === 'ocean'
            ? 520
            : kind === 'rain'
              ? 1800
              : kind === 'stream'
                ? 1100
                : 2600;
      filter.Q.value = kind === 'stream' ? 0.9 : 0.7;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.18, ctx.currentTime + 0.8);

      // Gentle ocean wave / rain modulation LFO
      if (kind === 'ocean' || kind === 'stream') {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = kind === 'ocean' ? 0.14 : 0.35;
        lfoGain.gain.value = kind === 'ocean' ? 220 : 180;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
        this.lfo = lfo;
      }

      source.connect(filter);
      filter.connect(gain);
      gain.connect(outputFor(ctx, 'ambient'));
      source.start();

      this.ctx = ctx;
      this.source = source;
      this.filter = filter;
      this.gain = gain;
      this.active = true;
    } catch {
      this.active = false;
    }
  }

  stop(): void {
    if (!this.active || !this.ctx || !this.gain) {
      this.stopImmediate();
      return;
    }
    const ctx = this.ctx;
    const gain = this.gain;
    this.active = false;
    try {
      gain.gain.cancelScheduledValues(ctx.currentTime);
      gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      setTimeout(() => this.stopImmediate(), 400);
    } catch {
      this.stopImmediate();
    }
  }

  get currentKind(): BackgroundSoundKind {
    return this.kind;
  }

  private stopImmediate(): void {
    try {
      this.lfo?.stop();
    } catch {
      // ignore
    }
    try {
      this.source?.stop();
    } catch {
      // ignore
    }
    try {
      this.filter?.disconnect();
      this.gain?.disconnect();
      if (this.ctx) void this.ctx.close().catch(() => undefined);
    } catch {
      // ignore
    }
    this.lfo = null;
    this.source = null;
    this.filter = null;
    this.gain = null;
    this.ctx = null;
    this.active = false;
  }
}

/** Lightweight microphone Voice Memo recorder backed by `getUserMedia` + `MediaRecorder`. */
export class QuickVoiceMemoRecorder {
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;

  async start(): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone unavailable in this context');
    }
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.chunks = [];
    this.startedAt = Date.now();
    this.recorder = new MediaRecorder(this.stream);
    this.recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) this.chunks.push(ev.data);
    };
    this.recorder.start(200);
  }

  async stop(): Promise<{ readonly url: string; readonly durationSec: number } | null> {
    const rec = this.recorder;
    const stream = this.stream;
    this.recorder = null;
    this.stream = null;
    if (!rec) return null;
    const durationSec = Math.max(1, Math.round((Date.now() - this.startedAt) / 1000));
    const blob = await new Promise<Blob>((resolve) => {
      rec.onstop = () => resolve(new Blob(this.chunks, { type: rec.mimeType || 'audio/webm' }));
      if (rec.state !== 'inactive') rec.stop();
      else resolve(new Blob(this.chunks, { type: 'audio/webm' }));
    });
    for (const track of stream?.getTracks() ?? []) track.stop();
    const url = typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(blob) : '';
    return { url, durationSec };
  }

  cancel(): void {
    try {
      if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    } catch {
      // ignore
    }
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.recorder = null;
    this.stream = null;
  }
}
