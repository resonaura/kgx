/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { outputFor } from '../../audio/engine.js';
import { CLASSIC_PRESETS, ClockClassicEngine } from './sound-classic.js';
import {
  ALARM_SOUNDS,
  CHIME_SOUNDS,
  CLASSIC_SOUNDS,
  CLOCK_SOUNDS,
  isMelodySound,
  MELODY_SOUNDS,
  soundLabelOf,
  soundOptionOf,
} from './sound-catalog.js';
import { CHIME_PRESETS, ClockSynthEngine } from './sound-synth.js';
import type { ClockChimeSoundId, ClockClassicSoundId, ClockSoundId } from './types.js';

export {
  ALARM_SOUNDS,
  CHIME_SOUNDS,
  CLASSIC_SOUNDS,
  CLOCK_SOUNDS,
  isMelodySound,
  MELODY_SOUNDS,
  soundLabelOf,
  soundOptionOf,
};

function createAudioContext(): AudioContext | null {
  if (typeof globalThis === 'undefined') return null;
  const ctor =
    (globalThis as { readonly AudioContext?: typeof AudioContext }).AudioContext ??
    (globalThis as { readonly webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!ctor) return null;
  try {
    return new ctor();
  } catch {
    return null;
  }
}

const REST_MS = 2000;

interface ActiveBufferTrack {
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
  readonly endTimer: ReturnType<typeof setTimeout> | null;
}

/**
 * Dual-engine Clock audio player supporting mastered M4A YuzuOS alarm melodies (with smooth
 * fade-in, tail fade-out, and seamless loop re-entry) alongside spring-reverb Web Audio chimes.
 */
export class ClockSoundPlayer {
  private readonly synth = new ClockSynthEngine();
  private readonly classic = new ClockClassicEngine();
  private readonly baseUrl: string;
  private readonly loadAsset: ((asset: string) => Promise<ArrayBuffer | null>) | undefined;
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  private readonly listeners = new Set<() => void>();
  private ctx: AudioContext | null = null;
  private loopTimer: ReturnType<typeof setTimeout> | null = null;
  private previewEndTimer: ReturnType<typeof setTimeout> | null = null;
  private activeTrack: ActiveBufferTrack | null = null;
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private htmlFadeTimer: ReturnType<typeof setInterval> | null = null;
  private currentSound: ClockSoundId | null = null;
  private playbackToken = 0;
  private restTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    baseUrl = '/sounds/alarms',
    loadAsset?: (asset: string) => Promise<ArrayBuffer | null>,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.loadAsset = loadAsset;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly playingSound = (): ClockSoundId | null => this.currentSound;

  private setCurrentSound(next: ClockSoundId | null): void {
    if (this.currentSound === next) return;
    this.currentSound = next;
    this.rest();
    for (const listener of this.listeners) listener();
  }

  /** What is silent lets go of the output, once its last sound has faded. */
  private rest(): void {
    clearTimeout(this.restTimer);
    if (this.currentSound !== null || !this.ctx) return;
    this.restTimer = setTimeout(() => {
      if (this.currentSound === null) void this.ctx?.suspend().catch(() => undefined);
    }, REST_MS);
  }

  private ensureContext(): AudioContext | null {
    if (!this.ctx) this.ctx = createAudioContext();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private urlFor(asset: string): string {
    return `${this.baseUrl}/${asset}`;
  }

  private loadBuffer(ctx: AudioContext, asset: string): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(asset);
    if (cached) return cached;
    const rawPromise: Promise<ArrayBuffer | null> = this.loadAsset
      ? this.loadAsset(asset).catch(() => null)
      : typeof fetch === 'function'
        ? fetch(this.urlFor(asset))
            .then((res) => (res.ok ? res.arrayBuffer() : null))
            .catch(() => null)
        : Promise.resolve(null);
    const pending = rawPromise
      .then((raw) => (raw ? ctx.decodeAudioData(raw.slice(0)) : null))
      .catch(() => null);
    this.buffers.set(asset, pending);
    return pending;
  }

  private clearTrackHandles(fadeOutSec = 0.25): void {
    if (this.loopTimer !== null) {
      clearTimeout(this.loopTimer);
      this.loopTimer = null;
    }
    if (this.previewEndTimer !== null) {
      clearTimeout(this.previewEndTimer);
      this.previewEndTimer = null;
    }
    if (this.activeTrack) {
      const track = this.activeTrack;
      this.activeTrack = null;
      if (track.endTimer !== null) clearTimeout(track.endTimer);
      const ctx = this.ctx;
      if (ctx) {
        const now = ctx.currentTime;
        try {
          track.gain.gain.cancelScheduledValues(now);
          track.gain.gain.setValueAtTime(Math.max(0.0001, track.gain.gain.value), now);
          track.gain.gain.linearRampToValueAtTime(0.0001, now + fadeOutSec);
          track.source.stop(now + fadeOutSec + 0.04);
        } catch {
          // Ignore already stopped source nodes.
        }
      }
    }
    if (this.htmlFadeTimer !== null) {
      clearInterval(this.htmlFadeTimer);
      this.htmlFadeTimer = null;
    }
    if (this.activeHtmlAudio) {
      const el = this.activeHtmlAudio;
      this.activeHtmlAudio = null;
      el.pause();
      el.currentTime = 0;
    }
    this.synth.fadeOut(this.ctx, fadeOutSec);
    this.classic.fadeOut(this.ctx, fadeOutSec);
  }

  private playHtmlFallback(
    asset: string,
    loop: boolean,
    fadeInSec: number,
    fadeOutSec: number,
    maxPlaySec: number | null,
    token: number,
  ): void {
    if (typeof Audio === 'undefined' || token !== this.playbackToken) return;
    try {
      const el = new Audio(this.urlFor(asset));
      el.loop = loop;
      el.volume = 0.02;
      this.activeHtmlAudio = el;
      const startAt = Date.now();
      const finMs = Math.max(150, fadeInSec * 1000);
      const totalMs = maxPlaySec !== null ? maxPlaySec * 1000 : null;
      const foutMs = Math.max(200, fadeOutSec * 1000);
      this.htmlFadeTimer = setInterval(() => {
        if (this.activeHtmlAudio !== el) return;
        const elapsed = Date.now() - startAt;
        if (totalMs !== null && elapsed >= totalMs) return void this.stop();
        let vol = 1;
        if (elapsed < finMs) {
          const u = elapsed / finMs;
          vol = u * u * (3 - 2 * u);
        }
        if (totalMs !== null && elapsed > totalMs - foutMs) {
          const rem = Math.max(0, (totalMs - elapsed) / foutMs);
          vol = Math.min(vol, rem * rem * (3 - 2 * rem));
        }
        el.volume = Math.max(0, Math.min(1, vol));
        if (totalMs === null && elapsed >= finMs && this.htmlFadeTimer !== null) {
          clearInterval(this.htmlFadeTimer);
          this.htmlFadeTimer = null;
        }
      }, 35);
      el.addEventListener('ended', () => {
        if (this.activeHtmlAudio === el && !loop) {
          this.activeHtmlAudio = null;
          this.setCurrentSound(null);
        }
      });
      void el.play().catch(() => undefined);
    } catch {
      // Headless or autoplay-blocked environment.
    }
  }

  private startDecodedBuffer(
    ctx: AudioContext,
    buffer: AudioBuffer,
    loop: boolean,
    fadeInSec: number,
    tailFadeSec: number,
    maxPlaySec: number | null,
    token: number,
  ): void {
    if (token !== this.playbackToken) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    src.connect(gain);
    gain.connect(outputFor(ctx, 'clock'));

    const now = ctx.currentTime + 0.02;
    const dur = Math.max(
      0.5,
      maxPlaySec !== null ? Math.min(buffer.duration, maxPlaySec) : buffer.duration,
    );
    const fin = Math.min(fadeInSec, dur * 0.28);
    const fout = Math.min(tailFadeSec, dur * 0.35);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1.0, now + fin);
    gain.gain.setValueAtTime(1.0, now + Math.max(fin, dur - fout));
    gain.gain.linearRampToValueAtTime(0.0001, now + dur);

    src.start(now);
    src.stop(now + dur + 0.05);

    const endTimer = setTimeout(
      () => {
        if (token !== this.playbackToken) return;
        this.activeTrack = null;
        if (loop) {
          this.loopTimer = setTimeout(() => {
            if (token !== this.playbackToken) return;
            this.startDecodedBuffer(ctx, buffer, true, 1.5, 2.2, null, token);
          }, 850);
        } else {
          this.setCurrentSound(null);
        }
      },
      Math.round(dur * 1000) + 40,
    );

    this.activeTrack = { source: src, gain, endTimer };
  }

  /**
   * Plays an audition of `sound`. Defaults to a short preview (~6.8s for melodies, one trimmed
   * phrase for studio chimes); pass `{ full: true }` to listen to the entire track or phrase.
   */
  preview(sound: ClockSoundId, options?: { readonly full?: boolean }): void {
    this.stop();
    if (sound === 'stop-playing') return;
    const full = options?.full === true;
    const token = ++this.playbackToken;
    this.setCurrentSound(sound);

    const option = soundOptionOf(sound);
    if (isMelodySound(option)) {
      const maxPlaySec = full ? null : 6.8;
      const fadeInSec = full ? 0.25 : 0.75;
      const tailFadeSec = full ? 0.8 : 1.85;
      const fallbackFadeOutSec = full ? 0.8 : 1.8;
      const ctx = this.ensureContext();
      if (!ctx) {
        this.playHtmlFallback(
          option.asset,
          false,
          fadeInSec,
          fallbackFadeOutSec,
          maxPlaySec,
          token,
        );
        return;
      }
      void this.loadBuffer(ctx, option.asset).then((buffer) => {
        if (token !== this.playbackToken) return;
        if (buffer) {
          this.startDecodedBuffer(ctx, buffer, false, fadeInSec, tailFadeSec, maxPlaySec, token);
        } else {
          this.playHtmlFallback(
            option.asset,
            false,
            fadeInSec,
            fallbackFadeOutSec,
            maxPlaySec,
            token,
          );
        }
      });
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;
    if (option.category === 'classic') {
      const classicId = option.id as ClockClassicSoundId;
      const durMs = this.classic.playPhrase(ctx, classicId, 1.0, 0.24, true);
      this.previewEndTimer = setTimeout(() => {
        if (token === this.playbackToken) this.setCurrentSound(null);
      }, durMs + 120);
      return;
    }
    const chimeId = option.id as ClockChimeSoundId;
    const presetMs = CHIME_PRESETS[chimeId]?.loopIntervalMs ?? 2_200;
    const interval = this.synth.playPhrase(
      ctx,
      chimeId,
      1.0,
      0.24,
      full ? undefined : Math.max(1.3, presetMs / 1000 - 0.5),
    );
    this.previewEndTimer = setTimeout(
      () => {
        if (token === this.playbackToken) this.setCurrentSound(null);
      },
      interval + (full ? 900 : 280),
    );
  }

  /** Toggles short audition preview for `sound`: stops smoothly if already playing, otherwise starts it. */
  togglePreview(sound: ClockSoundId): void {
    if (this.currentSound === sound) this.stop();
    else this.preview(sound);
  }

  /**
   * Loops the chosen alarm or timer sound with a gentle sunrise fade-in and smooth tail fade-out
   * between cycles until `stop()` is called.
   */
  startLoop(sound: ClockSoundId): void {
    this.stop();
    if (sound === 'stop-playing') return;
    const token = ++this.playbackToken;
    this.setCurrentSound(sound);

    const option = soundOptionOf(sound);
    if (isMelodySound(option)) {
      const ctx = this.ensureContext();
      if (!ctx) {
        this.playHtmlFallback(option.asset, true, 2.6, 2.2, null, token);
        return;
      }
      void this.loadBuffer(ctx, option.asset).then((buffer) => {
        if (token !== this.playbackToken) return;
        if (buffer) this.startDecodedBuffer(ctx, buffer, true, 2.8, 2.4, null, token);
        else this.playHtmlFallback(option.asset, true, 2.6, 2.2, null, token);
      });
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;
    if (option.category === 'classic') {
      const classicId = option.id as ClockClassicSoundId;
      const cycleMs = CLASSIC_PRESETS[classicId]?.loopIntervalMs ?? 1_400;
      let beat = 0;
      const scheduleClassic = (): void => {
        if (token !== this.playbackToken) return;
        const targetVol = beat === 0 ? 0.5 : beat === 1 ? 0.8 : 1.0;
        const fadeIn = beat === 0 ? 0.65 : 0.08;
        this.classic.playPhrase(ctx, classicId, targetVol, fadeIn, false);
        beat += 1;
        this.loopTimer = setTimeout(scheduleClassic, cycleMs);
      };
      scheduleClassic();
      return;
    }
    const chimeId = option.id as ClockChimeSoundId;
    const cycleMs = CHIME_PRESETS[chimeId]?.loopIntervalMs ?? 2_200;
    let beat = 0;
    const schedule = (): void => {
      if (token !== this.playbackToken) return;
      const targetVol = beat === 0 ? 0.52 : beat === 1 ? 0.8 : 1.0;
      const fadeIn = beat === 0 ? 0.95 : 0.18;
      this.synth.playPhrase(ctx, chimeId, targetVol, fadeIn);
      beat += 1;
      this.loopTimer = setTimeout(schedule, cycleMs);
    };
    schedule();
  }

  stop(): void {
    this.playbackToken += 1;
    this.clearTrackHandles(0.26);
    this.setCurrentSound(null);
  }

  dispose(): void {
    this.stop();
    clearTimeout(this.restTimer);
    this.synth.dispose();
    this.classic.dispose();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
