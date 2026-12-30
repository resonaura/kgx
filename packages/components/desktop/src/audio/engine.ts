/* SPDX-License-Identifier: Apache-2.0 */

import { bands, clamp, rms, type Alignment } from './sync.js';
export interface Strip {
  level: number;
  mute: boolean;
  solo: boolean;
  thru: boolean;
}
export interface Mix {
  volume: number;
  muted: boolean;
  target: string;
}
export const defaults: Mix = { target: '', volume: 1, muted: false };
export const unity: Strip = { level: 1, mute: false, solo: false, thru: true };
export interface Route {
  mix: Mix;
  members: Alignment[];
  strips: Strip[];
}
export type Resolve = (app: string) => Route;
export interface AudioEngineAdapter {
  update(resolve: Resolve): void;
  level(id: string): { rms: number; peak: number; hold: number };
  dispose(): void;
}
type Bus = {
  signature?: string;
  app: string;
  node: GainNode;
  meters: Map<string, AnalyserNode>;
  outputs: AudioNode[];
};
const environment: { attached?: WebAudioEngine } = {};
export function outputFor(ctx: AudioContext, app: string) {
  return environment.attached?.input(ctx, app) ?? ctx.destination;
}
function gain(ctx: AudioContext, amount: number) {
  const n = ctx.createGain();
  n.gain.value = amount;
  return n;
}
function filters(ctx: AudioContext, m: Alignment, source: AudioNode) {
  let last = source;
  if (m.filter !== 'off') {
    for (let i = 0; i < m.slope / 12; i++) {
      const f = ctx.createBiquadFilter();
      f.type = m.filter;
      f.frequency.value = m.hz;
      f.Q.value = m.slope === 24 ? -3.0103 : -6.0206;
      last = last.connect(f);
    }
  }
  if (m.equalize)
    bands.forEach((hz, i) => {
      const f = ctx.createBiquadFilter();
      f.type = 'peaking';
      f.frequency.value = Math.min(hz, ctx.sampleRate * 0.49);
      f.Q.value = 1.4;
      f.gain.value = m.eq[i];
      last = last.connect(f);
    });
  if (m.normalize) last = last.connect(ctx.createDynamicsCompressor());
  return last;
}
function channels(ctx: AudioContext, source: AudioNode, strips: Strip[]) {
  const solo = strips.slice(1).some((s) => s.solo);
  const split = source.connect(ctx.createChannelSplitter(2)),
    join = ctx.createChannelMerger(2);
  for (let i = 0; i < 2; i++) {
    const s = strips[i + 1] ?? unity;
    const node = gain(ctx, s.mute || !s.thru || (solo && !s.solo) ? 0 : s.level);
    split.connect(node, i);
    node.connect(join, 0, i);
  }
  return join;
}
function meter(ctx: AudioContext) {
  const m = ctx.createAnalyser();
  m.fftSize = 1024;
  return m;
}
function branch(ctx: AudioContext, source: AudioNode, m: Alignment, latency: boolean) {
  const input = gain(ctx, (m.volume ?? 1) * (m.invert ? -1 : 1) * 10 ** (m.gainDb / 20));
  if (m.mix === 'left' || m.mix === 'right') {
    const split = source.connect(ctx.createChannelSplitter(2));
    split.connect(input, m.mix === 'left' ? 0 : 1);
  } else {
    if (m.mix === 'mono' || m.role === 'LFE' || m.role === 'FC') {
      input.channelCount = 1;
      input.channelCountMode = 'explicit';
    }
    source.connect(input);
  }
  const y = filters(ctx, m, input);
  const pan = ctx.createStereoPanner();
  pan.pan.value = ['FL', 'SL', 'BL', 'TFL', 'TRL'].includes(m.role)
    ? -1
    : ['FR', 'SR', 'BR', 'TFR', 'TRR'].includes(m.role)
      ? 1
      : 0;
  const time = ctx.createDelay(12);
  time.delayTime.value = clamp((m.delay + (latency ? m.effective : 0)) / 1000, 0, 12);
  const analyser = meter(ctx);
  y.connect(pan).connect(time).connect(analyser);
  return analyser;
}
export function noise(rate: number, seconds = 1) {
  const samples = new Float32Array(Math.round(rate * seconds));
  let low = 0,
    mid = 0,
    high = 0,
    dc = 0;
  for (let i = 0; i < samples.length; i++) {
    const white = 2 * Math.random() - 1;
    low = 0.997 * low + 0.02 * white;
    mid = 0.96 * mid + 0.07 * white;
    high = 0.72 * high + 0.17 * white;
    const x = low + mid + high;
    dc += 0.01 * (x - dc);
    samples[i] =
      (x - dc) * 0.11 * Math.min(1, i / (rate * 0.01), (samples.length - i) / (rate * 0.015));
  }
  return samples;
}
export class WebAudioEngine implements AudioEngineAdapter {
  private ctx?: AudioContext;
  private buses = new Set<Bus>();
  private tests = new Map<string, AnalyserNode>();
  private held = new Map<string, { time: number; peak: number }>();
  private samples = new Float32Array(1024);
  constructor(private resolve: Resolve) {}
  attach() {
    environment.attached = this;
  }
  context() {
    if (!this.ctx || this.ctx.state === 'closed') this.ctx = new AudioContext();
    return this.ctx;
  }
  input(ctx: AudioContext, app: string) {
    for (const bus of this.buses) if (bus.app === app && bus.node.context === ctx) return bus.node;
    const bus: Bus = { app, node: gain(ctx, 1), meters: new Map(), outputs: [] };
    this.buses.add(bus);
    ctx.addEventListener('statechange', () => {
      if (ctx.state === 'closed') this.buses.delete(bus);
    });
    this.route(bus);
    return bus.node;
  }
  private route(bus: Bus) {
    const ctx = bus.node.context as AudioContext;
    if (ctx.state === 'closed') return;
    const { members, mix, strips } = this.resolve(bus.app);
    const master = strips[0] ?? unity;
    bus.node.gain.setTargetAtTime(
      mix.muted || master.mute || !master.thru ? 0 : mix.volume * master.level,
      ctx.currentTime,
      0.012,
    );
    const signature = JSON.stringify([members, strips.slice(1)]);
    if (bus.signature === signature) return;
    bus.signature = signature;
    bus.node.disconnect();
    for (const output of bus.outputs) output.disconnect();
    bus.outputs = [];
    bus.meters.clear();
    const m = meter(ctx);
    bus.node.connect(m);
    bus.meters.set(bus.app, m);
    const source = channels(ctx, m, strips);
    if (!members.length) {
      source.connect(ctx.destination);
      bus.outputs.push(source);
    }
    const sum = gain(ctx, 1 / Math.max(1, members.length));
    sum.connect(ctx.destination);
    bus.outputs.push(sum);
    for (const d of members) {
      const output = branch(ctx, source, d, true);
      output.connect(sum);
      bus.meters.set(d.id, output);
    }
  }
  update(resolve: Resolve) {
    this.resolve = resolve;
    for (const bus of this.buses) this.route(bus);
  }
  level(id: string) {
    let peak = 0,
      mean = 0;
    for (const node of [this.tests.get(id), ...[...this.buses].map((b) => b.meters.get(id))]) {
      if (!node) continue;
      node.getFloatTimeDomainData(this.samples);
      for (const s of this.samples) peak = Math.max(peak, Math.abs(s));
      mean = Math.max(mean, rms(this.samples));
    }
    const now = Date.now(),
      prev = this.held.get(id);
    if (!prev || now - prev.time > 800 || prev.peak < peak) this.held.set(id, { time: now, peak });
    return { rms: mean, peak, hold: this.held.get(id)?.peak ?? peak };
  }
  async test(
    members: Alignment[],
    kind: 'pink' | 'click' | 'pan' | 'chime' = 'pink',
    channel?: number,
  ) {
    const ctx = this.context();
    await ctx.resume();
    const click = kind === 'click';
    const data =
      kind === 'chime'
        ? Float32Array.from(
            { length: Math.round(ctx.sampleRate * 0.25) },
            (_, i) =>
              0.04 *
              Math.sin((2 * Math.PI * i * 660) / ctx.sampleRate) *
              Math.exp((-i * 20) / ctx.sampleRate),
          )
        : noise(ctx.sampleRate, click ? 0.025 : 1);
    const start = ctx.currentTime + 0.06;
    members.forEach((m, i) => {
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
      src.buffer.copyToChannel(data, 0);
      const meter = branch(ctx, src, m, true);
      this.tests.set(m.id, meter);
      if (channel !== undefined) {
        const n = ctx.destination.maxChannelCount || ctx.destination.channelCount;
        if (channel >= n) throw new RangeError('channel unavailable');
        ctx.destination.channelCount = Math.max(ctx.destination.channelCount, channel + 1);
        const join = ctx.createChannelMerger(ctx.destination.channelCount);
        meter.connect(join, 0, channel);
        join.connect(ctx.destination);
        src.onended = () => this.release(m.id, meter, join, m);
      } else {
        const output = gain(ctx, 1 / Math.max(1, members.length));
        meter.connect(output).connect(ctx.destination);
        src.onended = () => this.release(m.id, meter, output, m);
      }
      src.start(start + (kind === 'pan' ? i * 0.75 : 0));
    });
  }
  private release(id: string, meter: AnalyserNode, node: AudioNode, m: Alignment) {
    setTimeout(
      () => {
        node.disconnect();
        if (this.tests.get(id) === meter) this.tests.delete(id);
      },
      m.effective + m.delay + 150,
    );
  }
  async audition(app: string, chime = false) {
    const ctx = this.context();
    await ctx.resume();
    const src = ctx.createBufferSource(),
      data = chime
        ? Float32Array.from(
            { length: Math.floor(ctx.sampleRate * 0.25) },
            (_, i) =>
              0.04 *
              Math.sin((2 * Math.PI * 660 * i) / ctx.sampleRate) *
              Math.exp((-20 * i) / ctx.sampleRate),
          )
        : noise(ctx.sampleRate);
    src.buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
    src.buffer.copyToChannel(data, 0);
    src.connect(this.input(ctx, app));
    src.start();
  }
  dispose() {
    if (environment.attached === this) environment.attached = undefined;
    for (const b of this.buses) {
      b.node.disconnect();
      b.outputs.forEach((n) => n.disconnect());
    }
    this.buses.clear();
    this.tests.clear();
    this.held.clear();
    if (this.ctx && this.ctx.state !== 'closed')
      void this.ctx.close().catch(() => console.warn('AudioContext close failed'));
    this.ctx = undefined;
  }
}
