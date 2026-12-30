/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Synthesizes an original high-contrast harmonic locator sonar chime via WebAudio
 * (ascending crisp pings that ramp smoothly and loop cleanly until stopped).
 */
export function playLocatorChime(onEnded?: () => void): () => void {
  const Ctx =
    typeof globalThis.AudioContext === 'function'
      ? globalThis.AudioContext
      : (globalThis as { readonly webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!Ctx) {
    const timer = setTimeout(() => onEnded?.(), 4500);
    return () => clearTimeout(timer);
  }

  let closed = false;
  let ctx: AudioContext | null = null;
  let interval: ReturnType<typeof setInterval> | null = null;
  let autoStop: ReturnType<typeof setTimeout> | null = null;

  const stop = (): void => {
    if (closed) return;
    closed = true;
    if (interval !== null) clearInterval(interval);
    if (autoStop !== null) clearTimeout(autoStop);
    if (ctx) {
      void ctx.close().catch(() => undefined);
      ctx = null;
    }
    onEnded?.();
  };

  try {
    ctx = new Ctx();
    void ctx.resume().catch(() => undefined);
    const activeCtx = ctx;
    let pulseIndex = 0;

    const ping = (): void => {
      if (closed || !activeCtx) return;
      const t0 = activeCtx.currentTime + 0.02;
      const gain = activeCtx.createGain();
      const masterPeak = Math.min(0.32, 0.14 + pulseIndex * 0.045);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(masterPeak, t0 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.62);
      gain.connect(activeCtx.destination);

      const freqs = [1567.98, 2093.0, 2637.02];
      freqs.forEach((hz, idx) => {
        const osc = activeCtx.createOscillator();
        const part = activeCtx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        const start = t0 + idx * 0.075;
        osc.frequency.setValueAtTime(hz, start);
        part.gain.setValueAtTime(0.0001, start);
        part.gain.exponentialRampToValueAtTime(idx === 0 ? 0.85 : 0.48, start + 0.015);
        part.gain.exponentialRampToValueAtTime(0.0001, start + 0.36);
        osc.connect(part).connect(gain);
        osc.start(start);
        osc.stop(start + 0.38);
      });
      pulseIndex++;
    };

    ping();
    interval = setInterval(ping, 1150);
    autoStop = setTimeout(stop, 6800);
  } catch {
    autoStop = setTimeout(stop, 4500);
  }

  return stop;
}
