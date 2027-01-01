/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  AIRPLAY2_LATENCY_MS,
  latencyToNsec,
  type AirPlayEndpoint,
  type SoundPort,
} from '@kgx/desktop';
import { fields, text } from '../bus.js';
import type { Run } from './avahi.js';

/** The output that is heard nowhere here: what comes to it goes to the receivers. */
export const SHARED_SINK = 'yuzu_airplay';
/** Internal null-sink behind `SHARED_SINK` so `module-remap-sink` can publish PipeWire latency. */
export const SHARED_SINK_BUS = 'yuzu_airplay_bus';
/** A receiver starts no louder than this, whatever the computer itself was at. */
const LOUDEST = 60;

/** Returns true for internal virtual cast sinks that should stay hidden from user output pickers. */
export function isInternalCastSink(name: string): boolean {
  return name === SHARED_SINK || name === SHARED_SINK_BUS || /^yuzu_[0-9a-f]{32}_bus$/.test(name);
}

/** Those of Apple refuse the old protocol, although they still tell of it. */
const APPLE = /^(?:AudioAccessory|AppleTV|Mac|iMac|iPad|iPhone|RealityDevice)/i;
export const speaksRaop = ({ raop, model }: AirPlayEndpoint): boolean =>
  raop !== undefined && !APPLE.test(model || raop.am);

type Output = ReturnType<SoundPort['state']>['outputs'][number];

/** The output that PipeWire has for a receiver. Several of them may share one address. */
export function raopSink(outputs: readonly Output[], e: AirPlayEndpoint): Output | undefined {
  const all = outputs.filter(({ id }) => /^raop[._-]/.test(id));
  const here = all.filter(({ id }) => id.includes(e.ipAddress) || id.includes(e.host));
  return (
    all.find(({ id }) => id.endsWith(`.${e.ipAddress}.${e.raop?.port ?? e.port}`)) ??
    here.find(({ name }) => name === e.name) ??
    (here.length === 1 ? here[0] : undefined) ??
    all.find(({ name }) => name === e.name)
  );
}

/**
 * Publishes downstream latency (ms) on a PipeWire sink node via `ProcessLatency` so video players
 * (Chrome, Firefox, MPV, VLC, GStreamer) delay video presentation automatically for A/V lip-sync.
 */
export async function applyPipeWireSinkLatency(
  run: Run,
  sinkName: string,
  latencyMs: number,
): Promise<boolean> {
  const ns = latencyToNsec(latencyMs);
  if (ns <= 0) return false;
  try {
    const raw = await run('pactl', '-f', 'json', 'list', 'sinks');
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return false;
    const sink = parsed.map(fields).find((entry) => text(entry.name) === sinkName);
    const objectId = text(fields(sink?.properties)['object.id']);
    if (!/^\d+$/.test(objectId)) return false;
    await run('pw-cli', 'set-param', objectId, 'ProcessLatency', `{ ns = ${ns} }`);
    return true;
  } catch {
    return false;
  }
}

/**
 * Creates a silent virtual sink that advertises downstream `latencyMs` to PipeWire clients via
 * `module-remap-sink` -> `module-null-sink` + `ProcessLatency`, falling back to a plain null-sink
 * on PulseAudio servers where `module-remap-sink` is unavailable.
 */
export async function createCompensatedNullSink(
  run: Run,
  sinkName: string,
  description: string,
  latencyMs: number,
): Promise<{ readonly unload: () => Promise<void> }> {
  const busName = `${sinkName}_bus`;
  const modules = (await run('pactl', 'list', 'short', 'modules')).split('\n');
  // Unload dependent remap sinks before their backing null-sink.
  for (const target of [`sink_name=${sinkName}`, `sink_name=${busName}`]) {
    for (const line of modules) {
      if (line.includes(target)) {
        const id = line.split('\t')[0] ?? '';
        if (id) await run('pactl', 'unload-module', id).catch(() => undefined);
      }
    }
  }
  const busMod = await run(
    'pactl',
    'load-module',
    'module-null-sink',
    `sink_name=${busName}`,
    `sink_properties=device.description=${description}Bus`,
  );
  try {
    const remapMod = await run(
      'pactl',
      'load-module',
      'module-remap-sink',
      `sink_name=${sinkName}`,
      `master=${busName}`,
      `sink_properties=device.description=${description}`,
    );
    await applyPipeWireSinkLatency(run, sinkName, latencyMs);
    return {
      unload: async () => {
        await run('pactl', 'unload-module', remapMod).catch(() => undefined);
        await run('pactl', 'unload-module', busMod).catch(() => undefined);
      },
    };
  } catch {
    await run('pactl', 'unload-module', busMod).catch(() => undefined);
    const plainMod = await run(
      'pactl',
      'load-module',
      'module-null-sink',
      `sink_name=${sinkName}`,
      `sink_properties=device.description=${description}`,
    );
    return {
      unload: async () => {
        await run('pactl', 'unload-module', plainMod).catch(() => undefined);
      },
    };
  }
}

/** Makes an output the one of the system. What it gives back brings the last one back. */
export async function chooseSink(
  run: Run,
  sink: string,
  loud: number,
): Promise<() => Promise<void>> {
  const old = await run('pactl', 'get-default-sink');
  const level = Math.round(Math.min(LOUDEST, Math.max(0, loud)));
  await run('pactl', 'set-sink-volume', sink, `${level}%`);
  await run('pactl', 'set-default-sink', sink);
  return async () => {
    // The person may have chosen another one meanwhile.
    if (old && old !== sink && (await run('pactl', 'get-default-sink')) === sink)
      await run('pactl', 'set-default-sink', old);
  };
}

/** One output for all receivers at once. It is there as long as one of them plays. */
export class SharedSpeaker {
  private readonly active = new Map<symbol, number>();
  private advertisedLatencyMs = 0;
  private last: Promise<unknown> = Promise.resolve();
  private close: (() => Promise<void>) | undefined;

  constructor(private readonly run: Run) {}

  private queue<Value>(step: () => Promise<Value>): Promise<Value> {
    const next = this.last.then(step, step);
    this.last = next.catch(() => undefined);
    return next;
  }
  private async open(loud: number, latencyMs: number): Promise<void> {
    const { run } = this;
    const sink = await createCompensatedNullSink(run, SHARED_SINK, 'AirPlay', latencyMs);
    this.advertisedLatencyMs = latencyMs;
    try {
      const back = await chooseSink(run, SHARED_SINK, loud);
      this.close = async () => {
        this.advertisedLatencyMs = 0;
        await back();
        await sink.unload();
      };
    } catch (error) {
      this.advertisedLatencyMs = 0;
      await sink.unload();
      throw error;
    }
  }
  private async syncLatency(): Promise<void> {
    const maxLatency = Math.max(0, ...this.active.values());
    if (maxLatency <= 0 || maxLatency === this.advertisedLatencyMs) return;
    this.advertisedLatencyMs = maxLatency;
    await applyPipeWireSinkLatency(this.run, SHARED_SINK, maxLatency);
  }
  /** Settles once it is the output of the system. What it gives back is called once. */
  take(loud: number, latencyMs = AIRPLAY2_LATENCY_MS): Promise<() => Promise<void>> {
    return this.queue(async () => {
      const token = Symbol('airplay');
      if (this.active.size === 0) await this.open(loud, latencyMs);
      this.active.set(token, latencyMs);
      if (this.active.size > 1) await this.syncLatency();
      return () =>
        this.queue(async () => {
          if (!this.active.delete(token)) return;
          if (this.active.size > 0) {
            await this.syncLatency();
            return;
          }
          const { close } = this;
          this.close = undefined;
          await close?.();
        });
    });
  }
}
