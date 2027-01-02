/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { EQ_FREQUENCIES, type EqConfig } from './types.js';

export interface WebAudioCallbacks {
  readonly onTimeUpdate: (positionMs: number, durationMs: number) => void;
  readonly onEnded: () => void;
  readonly onFft: (bands: readonly number[]) => void;
  readonly onError: (message: string) => void;
}

/**
 * Browser Testbench audiophile Web Audio engine:
 * - Plays real HTTP audio streams (`HTMLAudioElement` wired into Web Audio `MediaElementSource`)
 * - Falls back cleanly to a lush ambient harmonic synthesizer when an external stream is
 *   CORS-restricted or offline so the Browser Testbench always has real audible sound,
 *   real-time 10-band `BiquadFilterNode` EQ, volume curve, and live 24-band `AnalyserNode` FFT!
 */
export class WebMusicAudioEngine {
  private ctx: AudioContext | null = null;
  private filters: BiquadFilterNode[] = [];
  private preamp: GainNode | null = null;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private mediaSrc: MediaElementAudioSourceNode | null = null;
  private synthOscs: OscillatorNode[] = [];
  private synthGain: GainNode | null = null;
  private synthTimer: ReturnType<typeof setInterval> | null = null;
  private fftTimer: ReturnType<typeof setInterval> | null = null;
  private mode: 'element' | 'synth' | 'idle' = 'idle';
  private synthPosMs = 0;
  private synthDurationMs = 195_000;
  private playing = false;
  private volume = 0.85;
  private muted = false;
  private eq: EqConfig;

  constructor(
    initialEq: EqConfig,
    private readonly callbacks: WebAudioCallbacks,
  ) {
    this.eq = initialEq;
  }

  private ensureGraph(): boolean {
    if (typeof window === 'undefined') return false;
    const AudioCtor = window.AudioContext;
    if (!AudioCtor) return false;
    if (!this.ctx) {
      this.ctx = new AudioCtor();
      this.preamp = this.ctx.createGain();
      this.filters = EQ_FREQUENCIES.map((freq) => {
        const f = this.ctx!.createBiquadFilter();
        f.type = 'peaking';
        f.frequency.value = freq;
        f.Q.value = 1.41;
        f.gain.value = 0;
        return f;
      });
      this.master = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.78;

      let node: AudioNode = this.preamp;
      for (const f of this.filters) {
        node.connect(f);
        node = f;
      }
      node.connect(this.master);
      this.master.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.applyEqNodes();
      this.applyVolumeNode();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return true;
  }

  private startFftLoop(): void {
    if (this.fftTimer) return;
    this.fftTimer = setInterval(() => {
      if (!this.playing) return;
      if (this.analyser) {
        const raw = new Uint8Array(this.analyser.frequencyBinCount);
        this.analyser.getByteFrequencyData(raw);
        const bands: number[] = [];
        const total = raw.length;
        for (let b = 0; b < 24; b += 1) {
          const i0 = Math.floor(Math.pow(total, b / 24)) - 1;
          const i1 = Math.max(i0 + 1, Math.floor(Math.pow(total, (b + 1) / 24)));
          let max = 0;
          for (let i = Math.max(0, i0); i < Math.min(total, i1); i += 1) {
            const val = raw[i] ?? 0;
            if (val > max) max = val;
          }
          bands.push(Number((max / 255).toFixed(3)));
        }
        this.callbacks.onFft(bands);
      } else {
        const t = Date.now() / 320;
        const bands = Array.from({ length: 24 }, (_, i) =>
          Number(
            Math.max(
              0.08,
              Math.min(0.95, 0.35 + 0.32 * Math.sin(t + i * 0.45) + 0.2 * Math.cos(t * 1.7 - i)),
            ).toFixed(3),
          ),
        );
        this.callbacks.onFft(bands);
      }
    }, 60);
  }

  private stopFftLoop(): void {
    if (this.fftTimer) {
      clearInterval(this.fftTimer);
      this.fftTimer = null;
    }
  }

  private stopSynth(): void {
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
    for (const osc of this.synthOscs) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Already stopped.
      }
    }
    this.synthOscs = [];
    if (this.synthGain) {
      try {
        this.synthGain.disconnect();
      } catch {
        // Ignore.
      }
      this.synthGain = null;
    }
  }

  async play(streamUrl: string | undefined, durationMs: number, seedHash = 0): Promise<void> {
    this.stopSynth();
    if (this.audioEl) {
      this.audioEl.pause();
    }
    this.playing = true;
    const hasAudio = this.ensureGraph();

    if (streamUrl && typeof Audio !== 'undefined') {
      try {
        if (!this.audioEl) {
          this.audioEl = new Audio();
          this.audioEl.crossOrigin = 'anonymous';
          this.audioEl.preload = 'auto';
          const emitTime = (): void => {
            if (this.mode !== 'element' || !this.audioEl) return;
            const dur =
              Number.isFinite(this.audioEl.duration) && this.audioEl.duration > 0
                ? Math.round(this.audioEl.duration * 1000)
                : durationMs;
            this.callbacks.onTimeUpdate(Math.round(this.audioEl.currentTime * 1000), dur);
          };
          this.audioEl.addEventListener('loadedmetadata', emitTime);
          this.audioEl.addEventListener('durationchange', emitTime);
          this.audioEl.addEventListener('timeupdate', emitTime);
          this.audioEl.addEventListener('ended', () => {
            if (this.mode === 'element') this.callbacks.onEnded();
          });
          if (hasAudio && this.ctx && this.preamp && !this.mediaSrc) {
            try {
              this.mediaSrc = this.ctx.createMediaElementSource(this.audioEl);
              this.mediaSrc.connect(this.preamp);
            } catch {
              // Cross-origin fallback plays directly through element.
            }
          }
        }
        this.mode = 'element';
        this.audioEl.src = streamUrl;
        this.audioEl.volume = this.mediaSrc ? 1 : this.muted ? 0 : this.volume;
        await this.audioEl.play();
        this.startFftLoop();
        return;
      } catch {
        // Retry once without CORS credentials for third-party radio/audio streams before synth fallback.
        try {
          const direct = new Audio(streamUrl);
          direct.volume = this.muted ? 0 : this.volume;
          this.audioEl = direct;
          this.mediaSrc = null;
          this.mode = 'element';
          direct.addEventListener('timeupdate', () => {
            if (this.mode !== 'element') return;
            const dur =
              Number.isFinite(direct.duration) && direct.duration > 0
                ? Math.round(direct.duration * 1000)
                : durationMs;
            this.callbacks.onTimeUpdate(Math.round(direct.currentTime * 1000), dur);
          });
          direct.addEventListener('ended', () => {
            if (this.mode === 'element') this.callbacks.onEnded();
          });
          await direct.play();
          this.startFftLoop();
          return;
        } catch {
          // Stream unavailable in offline testbench -> play gentle synth preview.
        }
      }
    }

    // Playable Web Audio ambient chord preview + accurate clock progression for lyrics & scrub bar.
    this.mode = 'synth';
    this.synthPosMs = 0;
    this.synthDurationMs = durationMs > 0 ? durationMs : 198_000;
    if (hasAudio && this.ctx && this.preamp) {
      const baseHz = [130.81, 146.83, 164.81, 174.61, 196.0][Math.abs(seedHash) % 5] ?? 146.83;
      const ratios = [1, 1.5, 1.875, 2.25];
      const gain = this.ctx.createGain();
      gain.gain.value = 0.055;
      gain.connect(this.preamp);
      this.synthGain = gain;
      this.synthOscs = ratios.map((r, idx) => {
        const osc = this.ctx!.createOscillator();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.value = baseHz * r;
        osc.connect(gain);
        osc.start();
        return osc;
      });
    }
    this.startSynthClock();
    this.startFftLoop();
  }

  private startSynthClock(): void {
    if (this.synthTimer) clearInterval(this.synthTimer);
    let last = Date.now();
    this.synthTimer = setInterval(() => {
      if (!this.playing || this.mode !== 'synth') {
        last = Date.now();
        return;
      }
      const now = Date.now();
      this.synthPosMs += now - last;
      last = now;
      if (this.synthPosMs >= this.synthDurationMs) {
        this.synthPosMs = this.synthDurationMs;
        this.callbacks.onTimeUpdate(this.synthPosMs, this.synthDurationMs);
        this.callbacks.onEnded();
      } else {
        this.callbacks.onTimeUpdate(this.synthPosMs, this.synthDurationMs);
      }
    }, 100);
  }

  setPlaying(next: boolean): void {
    this.playing = next;
    if (this.mode === 'element' && this.audioEl) {
      if (next) void this.audioEl.play().catch((e: unknown) => this.callbacks.onError(String(e)));
      else this.audioEl.pause();
    } else if (this.mode === 'synth' && this.synthGain && this.ctx) {
      this.synthGain.gain.setTargetAtTime(next ? 0.055 : 0.0001, this.ctx.currentTime, 0.04);
    }
    if (next) this.startFftLoop();
    else this.stopFftLoop();
  }

  seek(positionMs: number): void {
    if (this.mode === 'element' && this.audioEl) {
      this.audioEl.currentTime = Math.max(0, positionMs / 1000);
    } else if (this.mode === 'synth') {
      this.synthPosMs = Math.max(0, Math.min(this.synthDurationMs, positionMs));
      this.callbacks.onTimeUpdate(this.synthPosMs, this.synthDurationMs);
    }
  }

  setVolume(volume: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    this.applyVolumeNode();
    if (this.audioEl && !this.mediaSrc) {
      this.audioEl.volume = this.muted ? 0 : this.volume;
    }
  }

  setEq(eq: EqConfig): void {
    this.eq = eq;
    this.applyEqNodes();
  }

  private applyVolumeNode(): void {
    if (!this.master || !this.ctx) return;
    const v = this.muted ? 0 : this.volume * this.volume;
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  private applyEqNodes(): void {
    if (!this.ctx || !this.preamp) return;
    const preampGain = this.eq.enabled ? Math.pow(10, this.eq.preampDb / 20) : 1;
    this.preamp.gain.setTargetAtTime(preampGain, this.ctx.currentTime, 0.02);
    for (let i = 0; i < this.filters.length; i += 1) {
      const f = this.filters[i];
      if (!f) continue;
      const db = this.eq.enabled ? (this.eq.gainsDb[i] ?? 0) : 0;
      f.gain.setTargetAtTime(db, this.ctx.currentTime, 0.02);
    }
  }

  dispose(): void {
    this.stopFftLoop();
    this.stopSynth();
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.src = '';
      this.audioEl = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
