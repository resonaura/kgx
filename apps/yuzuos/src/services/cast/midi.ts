/* SPDX-License-Identifier: Apache-2.0 */

import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { MidiEngineAdapter, MidiPort } from '@kgx/desktop/programs';
import { run } from './avahi.js';

export function alsaPorts(inputs: string, outputs: string) {
  const ports = new Map<string, MidiPort>();
  for (const [source, lines] of [
    [true, inputs],
    [false, outputs],
  ] as const) {
    let client = '',
      label = '';
    for (const row of lines.split('\n')) {
      const header = /^client (\d+): '(.+)' \[type=/.exec(row);
      if (header) {
        label = header[2];
        client = header[1] === '0' || /^PipeWire-(System|RT-Event)$/.test(label) ? '' : header[1];
        continue;
      }
      const p = /^\s+(\d+) '(.+)'/.exec(row);
      if (!client || !p) continue;
      const id = client + ':' + p[1],
        name = p[2].trim() || label,
        prev = ports.get(id);
      ports.set(id, {
        id,
        name,
        kind: 'alsa',
        source: source || !!prev?.source,
        destination: !source || !!prev?.destination,
      });
    }
  }
  return [...ports.values()];
}

export function alsaMessage(row: string) {
  const event = /^\s*(\d+:\d+)\s+(.+)$/.exec(row);
  if (!event) return;
  const [, id, raw] = event;
  const controls = new Map([
    ['Start', 250],
    ['Stop', 252],
    ['Clock', 248],
    ['Continue', 251],
  ]);
  const system = controls.get(raw.trim());
  if (system) return { id, data: [system] };
  const numbers = raw.match(/-?\d+/g)?.map(Number);
  if (!numbers) return;
  const [ch, a, b] = numbers;
  if (ch < 0 || ch > 15) return;
  const data = raw.startsWith('Note on')
    ? [144 + ch, a, b]
    : raw.startsWith('Note off')
      ? [128 + ch, a, b]
      : raw.startsWith('Control change')
        ? [176 + ch, a, b]
        : raw.startsWith('Program change')
          ? [192 + ch, a]
          : raw.startsWith('Pitch bend')
            ? [224 + ch, (a + 8192) & 127, (a + 8192) >> 7]
            : raw.startsWith('Channel pressure')
              ? [208 + ch, a]
              : [];
  if (data.length && data.slice(1).every((n) => Number.isInteger(n) && n >= 0 && n < 128))
    return { id, data };
}

export class AlsaMidi implements MidiEngineAdapter {
  private ports: MidiPort[] = [];
  private pending = Promise.resolve();
  constructor(private error: () => void) {}
  async open(list: (p: MidiPort[]) => void, receive: (id: string, data: number[]) => void) {
    let closed = false,
      stop: (() => void) | undefined,
      timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      const ports = alsaPorts(await run('aconnect', '-i'), await run('aconnect', '-o'));
      if (closed) return;
      if (stop && JSON.stringify(ports) === JSON.stringify(this.ports)) return;
      stop?.();
      this.ports = ports;
      list(ports);
      const inputs = ports.filter((p) => p.source).map((p) => p.id);
      if (!inputs.length) return;
      const child = spawn('stdbuf', ['-oL', 'aseqdump', '-p', inputs.join(',')], {
        stdio: ['ignore', 'pipe', 'ignore'],
        env: { ...process.env, LC_ALL: 'C' },
      });
      const lines = createInterface({ input: child.stdout });
      const cleanup = () => {
        lines.close();
        child.kill();
      };
      stop = cleanup;
      lines.on('line', (row) => {
        const e = alsaMessage(row);
        if (e && !closed && stop === cleanup) receive(e.id, e.data);
      });
      child.on('error', this.error);
      child.on('close', () => {
        if (stop === cleanup) {
          stop = undefined;
          if (!closed) this.error();
        }
      });
    };
    const watch = () => {
      if (!closed) timer = setTimeout(() => void read().catch(this.error).finally(watch), 3000);
    };
    await read();
    watch();
    return () => {
      closed = true;
      clearTimeout(timer);
      stop?.();
      this.ports = [];
    };
  }
  send(id: string, data: number[]) {
    if (
      !this.ports.some((p) => p.destination && p.id === id) ||
      !data.length ||
      data.length > 1024 ||
      data.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
    )
      throw new Error('Invalid MIDI destination or payload');
    const bytes = data.map((n) => n.toString(16).padStart(2, '0')).join(' ');
    this.pending = this.pending
      .then(async () => {
        await run('aseqsend', '-p', id, bytes);
      })
      .catch(this.error);
  }
}
