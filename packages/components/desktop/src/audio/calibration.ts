/* SPDX-License-Identifier: Apache-2.0 */

import {
  arrival,
  chirp,
  rms,
  travel,
  distance,
  type Member,
  type CalibrationResult,
  type Position,
} from './sync.js';

export interface SyncCalibrationAdapter {
  measure(m: Member, listener: Position): Promise<CalibrationResult>;
  close(): void;
}
export class CalibrationSession implements SyncCalibrationAdapter {
  private stream?: MediaStream;
  private input?: MediaStreamAudioSourceNode;
  private meter?: AnalyserNode;
  private cancel?: () => void;
  private closed = false;
  private source?: AudioBufferSourceNode;
  constructor(
    private ctx: AudioContext,
    readonly simulated: boolean,
  ) {}
  async start(mic: string) {
    await this.ctx.resume();
    if (this.simulated) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        autoGainControl: false,
        noiseSuppression: false,
        ...(mic ? { deviceId: { exact: mic } } : {}),
      },
    });
    if (this.closed) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    this.input = this.ctx.createMediaStreamSource(stream);
    this.meter = this.ctx.createAnalyser();
    this.input.connect(this.meter);
  }
  noise() {
    if (!this.meter) return undefined;
    const data = new Float32Array(this.meter.fftSize);
    this.meter.getFloatTimeDomainData(data);
    return 20 * Math.log10(Math.max(1e-8, rms(data)));
  }
  async measure(m: Member, listener: Position) {
    if (this.closed) throw new Error('cancelled');
    const ctx = this.ctx,
      rate = ctx.sampleRate,
      ref = chirp(rate);
    const src = ctx.createBufferSource();
    this.source = src;
    const buffer = ctx.createBuffer(1, ref.length, rate);
    buffer.copyToChannel(ref, 0);
    src.buffer = buffer;
    src.connect(ctx.destination);
    if (this.simulated) {
      const n = Math.round((rate * (m.latency + travel(distance(m, listener)))) / 1000);
      const samples = new Float32Array(n + ref.length + 256);
      samples.set(
        ref.map((v) => v / Math.max(1, distance(m, listener))),
        n,
      );
      await new Promise<void>((resolve, reject) => {
        this.cancel = () => reject(new Error('cancelled'));
        src.onended = () => resolve();
        src.start();
      });
      return arrival(m.id, ref, samples, rate);
    }
    const input = this.input;
    if (!input) throw new Error('microphone unavailable');
    // Schedule only once capture is flowing. Both positions use the context's frame clock.
    const captured = new Float32Array(Math.ceil(rate * Math.max(0.65, m.latency / 1000 + 0.65)));
    const processor = ctx.createScriptProcessor(1024, 1, 1);
    try {
      await new Promise<void>((resolve, reject) => {
        let start = 0;
        const timeout = setTimeout(() => reject(new Error('capture timeout')), 6000);
        this.cancel = () => {
          clearTimeout(timeout);
          reject(new Error('cancelled'));
        };
        processor.onaudioprocess = (e) => {
          if (!start) {
            start = e.playbackTime + 0.1;
            src.start(start);
          }
          const data = e.inputBuffer.getChannelData(0);
          const at = Math.round((e.playbackTime - start) * rate);
          if (at + data.length <= 0) return;
          if (at < captured.length)
            captured.set(data.subarray(Math.max(0, -at), captured.length - at), Math.max(0, at));
          if (at + data.length >= captured.length) {
            clearTimeout(timeout);
            resolve();
          }
        };
        input.connect(processor);
        processor.connect(ctx.destination);
      });
      return arrival(m.id, ref, captured, rate);
    } finally {
      processor.onaudioprocess = null;
      processor.disconnect();
      input.disconnect(processor);
      src.disconnect();
      this.cancel = undefined;
    }
  }
  close() {
    this.closed = true;
    this.cancel?.();
    this.source?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.meter?.disconnect();
    this.input?.disconnect();
  }
}
