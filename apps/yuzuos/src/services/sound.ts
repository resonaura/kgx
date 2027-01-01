/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import {
  BLUETOOTH_AVDTP_MIN_MS,
  createValue,
  latencyToNsec,
  latencyToUsec,
  resolveSinkLatency,
  type SoundPort,
} from '@kgx/desktop';
import type { SoundInput, SoundOutput, SoundState } from '@kgx/shell';
import { fields, text } from './bus.js';
import { absent } from './absent.js';
import { isInternalCastSink } from './cast/speaker.js';

const nothing = (): void => undefined;
export const unavailableSound: SoundPort = {
  ...absent({ available: false, volume: 0, muted: false, outputs: [] }),
  setVolume: nothing,
  mute: nothing,
  select: nothing,
};

const run = promisify(execFile);

/** Runs a PipeWire / PulseAudio control CLI and returns stdout. Tests pass a stub. */
export type Pactl = (args: readonly string[]) => Promise<string>;
const pactl: Pactl = async (args) =>
  (await run('pactl', [...args], { env: { ...process.env, LC_ALL: 'C' } })).stdout;
const pwCli: Pactl = async (args) =>
  (await run('pw-cli', [...args], { env: { ...process.env, LC_ALL: 'C' } })).stdout;

const percent = (value: unknown): number => Number.parseInt(text(value), 10) || 0;

function parseNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  const raw = text(value).trim();
  if (!raw) return undefined;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Parses PulseAudio / PipeWire card port `latency_offset` (e.g. `"190000 usec"` or `190000`). */
export function parseLatencyUsec(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value) : 0;
  const match = /-?\d+/.exec(text(value));
  return match ? Number.parseInt(match[0], 10) : 0;
}

function inputKindOf(name: string, description: string): SoundInput['kind'] {
  const lowered = `${name} ${description}`.toLowerCase();
  if (lowered.includes('bluez') || lowered.includes('bluetooth')) return 'bluetooth';
  if (lowered.includes('usb')) return 'usb';
  if (lowered.includes('virtual') || lowered.includes('loopback') || lowered.includes('null'))
    return 'virtual';
  return 'builtin';
}

function inputsOf(sourcesJson: string | undefined, chosenSource: string): readonly SoundInput[] {
  if (!sourcesJson?.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(sourcesJson);
    const all = Array.isArray(parsed) ? parsed.map(fields) : [];
    return all
      .filter((entry) => {
        const name = text(entry.name);
        if (!name || name.endsWith('.monitor')) return false;
        const props = fields(entry.properties);
        return text(props['device.class']) !== 'monitor';
      })
      .map((entry) => {
        const id = text(entry.name);
        const name = text(entry.description) || id;
        return {
          id,
          name,
          kind: inputKindOf(id, name),
          selected: id === chosenSource,
        };
      });
  } catch {
    return [];
  }
}

interface ParsedSink {
  readonly id: string;
  readonly name: string;
  readonly objectId?: string;
  readonly cardName?: string;
  readonly activePort?: string;
  readonly actualLatencyUsec: number;
  readonly output: SoundOutput;
}

interface AppliedCompensation {
  readonly method: 'card' | 'node';
  readonly key: string;
  readonly value: number;
}

function parseSinks(
  json: string,
  chosen: string,
  cardPortOffsets: ReadonlyMap<string, number>,
  applied?: ReadonlyMap<string, AppliedCompensation>,
): { readonly all: readonly Record<string, unknown>[]; readonly sinks: readonly ParsedSink[] } {
  const raw: unknown = JSON.parse(json);
  const all = Array.isArray(raw) ? raw.map(fields) : [];
  const sinks: ParsedSink[] = [];
  for (const entry of all) {
    const id = text(entry.name);
    if (!id || isInternalCastSink(id)) continue;
    const name = text(entry.description) || id;
    const props = fields(entry.properties);
    const objectId = text(props['object.id']);
    const cardName = text(props['device.name']) || undefined;
    const activePort = text(entry.active_port) || undefined;
    const portKey = cardName && activePort ? `${cardName}\0${activePort}` : undefined;
    const portOffsetUsec = portKey ? (cardPortOffsets.get(portKey) ?? 0) : 0;
    const prevApplied = applied?.get(id);
    const isAutoOffset =
      portKey !== undefined &&
      prevApplied?.method === 'card' &&
      prevApplied.key === portKey &&
      prevApplied.value === portOffsetUsec;
    const manualPortOffsetMs =
      !isAutoOffset && portOffsetUsec > 0 ? portOffsetUsec / 1000 : undefined;
    const actualLatencyUsec = Math.max(0, parseNumber(fields(entry.latency).actual) ?? 0);
    // Hardware AVDTP latency excludes any port offset already applied on the card.
    const hardwareLatencyMs = Math.max(0, (actualLatencyUsec - portOffsetUsec) / 1000);
    const internalNs = parseNumber(props['latency.internal.ns']);
    const resolved = resolveSinkLatency({
      id,
      name,
      codec: text(props['api.bluez5.codec']) || undefined,
      profile: text(props['api.bluez5.profile']) || undefined,
      sessionLatencyMs: parseNumber(props['sess.latency.msec']),
      internalLatencyMs: internalNs !== undefined && internalNs > 0 ? internalNs / 1e6 : undefined,
      reportedLatencyMs: hardwareLatencyMs >= BLUETOOTH_AVDTP_MIN_MS ? hardwareLatencyMs : undefined,
      portOffsetMs: manualPortOffsetMs,
    });
    const output: SoundOutput = {
      id,
      name,
      selected: id === chosen,
      latencyMs: resolved.ms,
      transport: resolved.transport,
      latencySource: resolved.source,
      ...(resolved.codec ? { codec: resolved.codec } : {}),
    };
    sinks.push({
      id,
      name,
      objectId: /^\d+$/.test(objectId) ? objectId : undefined,
      cardName,
      activePort,
      actualLatencyUsec,
      output,
    });
  }
  return { all, sinks };
}

function parseCardPortOffsets(cardsJson: string | undefined): Map<string, number> {
  const offsets = new Map<string, number>();
  if (!cardsJson?.trim()) return offsets;
  try {
    const parsed: unknown = JSON.parse(cardsJson);
    if (!Array.isArray(parsed)) return offsets;
    for (const rawCard of parsed) {
      const card = fields(rawCard);
      const cardName = text(card.name);
      if (!cardName) continue;
      for (const [portName, rawPort] of Object.entries(fields(card.ports))) {
        const port = fields(rawPort);
        offsets.set(`${cardName}\0${portName}`, parseLatencyUsec(port.latency_offset));
      }
    }
  } catch {
    return offsets;
  }
  return offsets;
}

function buildSoundState(
  all: readonly Record<string, unknown>[],
  sinks: readonly ParsedSink[],
  chosen: string,
  sourcesJson?: string,
  chosenSource = '',
): SoundState {
  const sink = all.find(({ name }) => name === chosen);
  // Left and right may differ; the louder one is what the slider shows.
  const levels = Object.values(fields(sink?.volume)).map((side) =>
    percent(fields(side).value_percent),
  );
  const inputs = inputsOf(sourcesJson, chosenSource);
  return {
    available: sink !== undefined,
    volume: Math.min(100, Math.max(0, ...levels)),
    muted: sink?.mute === true,
    outputs: sinks.map((entry) => entry.output),
    ...(inputs.length > 0 ? { inputs } : {}),
  };
}

export function soundOf(
  json: string,
  chosen: string,
  sourcesJson?: string,
  chosenSource = '',
  cardsJson?: string,
): SoundState {
  const cardOffsets = parseCardPortOffsets(cardsJson);
  const { all, sinks } = parseSinks(json, chosen, cardOffsets);
  return buildSoundState(all, sinks, chosen, sourcesJson, chosenSource);
}

/**
 * Automatically applies PipeWire latency compensation for wireless sinks (AirPlay RAOP and
 * Bluetooth A2DP/LE Audio/HFP) so every video player in the OS stays lip-synced without manual
 * calibration, while respecting hardware AVDTP Delay Reporting and user-configured offsets.
 */
async function compensateWirelessSinks(
  sinks: readonly ParsedSink[],
  cardOffsets: ReadonlyMap<string, number>,
  applied: Map<string, AppliedCompensation>,
  ask: Pactl,
  pw: Pactl,
): Promise<void> {
  const liveIds = new Set(sinks.map((s) => s.id));
  for (const id of applied.keys()) {
    if (!liveIds.has(id)) applied.delete(id);
  }
  for (const sink of sinks) {
    const { transport, latencyMs = 0, latencySource } = sink.output;
    if (transport === 'airplay' && sink.objectId && latencyMs > 0) {
      const ns = latencyToNsec(latencyMs);
      const prev = applied.get(sink.id);
      if (prev?.method === 'node' && prev.key === sink.objectId && prev.value === ns) continue;
      applied.set(sink.id, { method: 'node', key: sink.objectId, value: ns });
      await pw(['set-param', sink.objectId, 'ProcessLatency', `{ ns = ${ns} }`]).catch(
        () => undefined,
      );
      continue;
    }

    if (transport !== 'bluetooth') continue;
    const prev = applied.get(sink.id);
    if (sink.cardName && sink.activePort) {
      const portKey = `${sink.cardName}\0${sink.activePort}`;
      const currentUsec = cardOffsets.get(portKey) ?? 0;
      if (latencySource === 'reported') {
        // Hardware AVDTP Delay Reporting is active: clear any previous auto profile offset.
        if (prev?.method === 'card' && prev.key === portKey && prev.value > 0 && currentUsec === prev.value) {
          applied.set(sink.id, { method: 'card', key: portKey, value: 0 });
          await ask(['set-port-latency-offset', sink.cardName, sink.activePort, '0']).catch(
            () => undefined,
          );
        }
        continue;
      }
      // Preserve a manual user offset that we did not install ourselves.
      if (currentUsec !== 0 && !(prev?.method === 'card' && prev.key === portKey && prev.value === currentUsec)) {
        continue;
      }
      const targetUsec = latencyToUsec(latencyMs);
      if (targetUsec <= 0 || currentUsec === targetUsec) continue;
      applied.set(sink.id, { method: 'card', key: portKey, value: targetUsec });
      await ask([
        'set-port-latency-offset',
        sink.cardName,
        sink.activePort,
        String(targetUsec),
      ]).catch(() => undefined);
    } else if (sink.objectId && latencySource === 'profile' && latencyMs > 0) {
      const ns = latencyToNsec(latencyMs);
      if (prev?.method === 'node' && prev.key === sink.objectId && prev.value === ns) continue;
      applied.set(sink.id, { method: 'node', key: sink.objectId, value: ns });
      await pw(['set-param', sink.objectId, 'ProcessLatency', `{ ns = ${ns} }`]).catch(
        () => undefined,
      );
    }
  }
}

/** The sound of PipeWire or PulseAudio, by the `pactl` that both have. */
export async function openSound(
  report: (message: string) => void,
  ask: Pactl = pactl,
  watch: (changed: () => void) => () => void = watchSinks,
  pw: Pactl = pwCli,
): Promise<{ readonly port: SoundPort; readonly stop: () => void }> {
  const state = createValue<SoundState>({ available: false, volume: 0, muted: false, outputs: [] });
  const applied = new Map<string, AppliedCompensation>();
  const read = async (): Promise<void> => {
    const [sinksJson, chosen, sources, chosenSource] = await Promise.all([
      ask(['-f', 'json', 'list', 'sinks']),
      ask(['get-default-sink']),
      ask(['-f', 'json', 'list', 'sources']).catch(() => ''),
      ask(['get-default-source']).catch(() => ''),
    ]);
    const needsCards = /bluez|bluetooth/i.test(sinksJson);
    const cardsJson = needsCards
      ? await ask(['-f', 'json', 'list', 'cards']).catch(() => '')
      : '';
    const cardOffsets = parseCardPortOffsets(cardsJson);
    const chosenSink = chosen.trim();
    const { all, sinks } = parseSinks(sinksJson, chosenSink, cardOffsets, applied);
    await compensateWirelessSinks(sinks, cardOffsets, applied, ask, pw);
    const next = buildSoundState(all, sinks, chosenSink, sources, chosenSource.trim());
    state.set(() => next);
  };
  const tell = (error: unknown): void => report(`Sound: ${String(error)}`);
  let last = Promise.resolve();
  const then = (step: () => Promise<unknown>): void => {
    last = last.then(async () => void (await step())).catch(tell);
  };
  await read();
  const stop = watch(() => then(read));
  return {
    stop,
    port: {
      state: state.state,
      subscribe: state.subscribe,
      setVolume: (volume) => {
        const level = Math.round(Math.max(0, Math.min(100, volume)));
        // The slider does not wait for the service.
        state.set((before) => ({ ...before, volume: level }));
        then(() => ask(['set-sink-volume', '@DEFAULT_SINK@', `${level}%`]));
      },
      mute: (on) => then(() => ask(['set-sink-mute', '@DEFAULT_SINK@', on ? '1' : '0'])),
      select: (output) => then(() => ask(['set-default-sink', output])),
      selectInput: (input) => then(() => ask(['set-default-source', input])),
    },
  };
}

function watchSinks(changed: () => void): () => void {
  const events = spawn('pactl', ['subscribe'], {
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, LC_ALL: 'C' },
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  events.on('error', () => undefined); // `read` has told of a `pactl` that is not there.
  events.stdout.on('data', (chunk: Buffer) => {
    if (!/ on (?:sink|source|server) /.test(`${chunk.toString()} `)) return;
    clearTimeout(timer);
    timer = setTimeout(changed, 60);
  });
  return () => {
    clearTimeout(timer);
    events.kill();
  };
}
