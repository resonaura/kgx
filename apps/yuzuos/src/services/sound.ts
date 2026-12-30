/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { createValue, type SoundPort } from '@kgx/desktop';
import type { SoundInput, SoundState } from '@kgx/shell';
import { fields, text } from './bus.js';
import { absent } from './absent.js';
import { SHARED_SINK } from './cast/speaker.js';
const nothing = (): void => undefined;
export const unavailableSound: SoundPort = {
  ...absent({ available: false, volume: 0, muted: false, outputs: [] }),
  setVolume: nothing,
  mute: nothing,
  select: nothing,
};

const run = promisify(execFile);

/** Runs `pactl` and gives what it prints. A test gives one of its own. */
export type Pactl = (args: readonly string[]) => Promise<string>;
const pactl: Pactl = async (args) =>
  (await run('pactl', [...args], { env: { ...process.env, LC_ALL: 'C' } })).stdout;

const percent = (value: unknown): number => Number.parseInt(text(value), 10) || 0;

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

export function soundOf(
  json: string,
  chosen: string,
  sourcesJson?: string,
  chosenSource = '',
): SoundState {
  const sinks: unknown = JSON.parse(json);
  const all = Array.isArray(sinks) ? sinks.map(fields) : [];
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
    // The one for the receivers of AirPlay is chosen by them.
    outputs: all
      .filter(({ name }) => name !== SHARED_SINK)
      .map(({ name, description }) => ({
        id: text(name),
        name: text(description) || text(name),
        selected: name === chosen,
      })),
    ...(inputs.length > 0 ? { inputs } : {}),
  };
}

/** The sound of PipeWire or PulseAudio, by the `pactl` that both have. */
export async function openSound(
  report: (message: string) => void,
  ask: Pactl = pactl,
  watch: (changed: () => void) => () => void = watchSinks,
): Promise<{ readonly port: SoundPort; readonly stop: () => void }> {
  const state = createValue<SoundState>({ available: false, volume: 0, muted: false, outputs: [] });
  const read = async (): Promise<void> => {
    const [sinks, chosen, sources, chosenSource] = await Promise.all([
      ask(['-f', 'json', 'list', 'sinks']),
      ask(['get-default-sink']),
      ask(['-f', 'json', 'list', 'sources']).catch(() => ''),
      ask(['get-default-source']).catch(() => ''),
    ]);
    const next = soundOf(sinks, chosen.trim(), sources, chosenSource.trim());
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
