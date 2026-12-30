/* SPDX-License-Identifier: Apache-2.0 */

import { createValue } from '../core/value.js';
export interface MidiPort {
  id: string;
  name: string;
  source: boolean;
  destination: boolean;
  kind: 'iac' | 'web' | 'ble' | 'rtp' | 'demo' | 'alsa';
  manufacturer?: string;
  model?: string;
}
export interface RtpMidiSession {
  readonly id: string;
  readonly name: string;
  readonly bonjourName: string;
  readonly port: number;
  readonly enabled: boolean;
  readonly allow: 'anyone' | 'directory';
}
export interface RtpMidiPeer {
  readonly id: string;
  readonly name: string;
  readonly host: string;
  readonly port: number;
  readonly connected: boolean;
  readonly latencyMs: number;
}
export interface BleMidiDevice {
  readonly id: string;
  readonly name: string;
  readonly connected: boolean;
}
export interface MidiEngineAdapter {
  open(
    list: (ports: MidiPort[]) => void,
    receive: (port: string, data: number[]) => void,
  ): Promise<() => void>;
  send(port: string, data: number[]): void;
}
export class WebMidiAdapter implements MidiEngineAdapter {
  private access?: MIDIAccess;
  async open(list: (ports: MidiPort[]) => void, receive: (port: string, data: number[]) => void) {
    const access = await navigator.requestMIDIAccess({ sysex: true });
    this.access = access;
    const refresh = () => {
      const ports: MidiPort[] = [];
      access.inputs.forEach((p) => {
        p.onmidimessage = (e) => {
          if (e.data) receive('in:' + p.id, Array.from(e.data));
        };
        if (p.state === 'connected')
          ports.push({
            id: 'in:' + p.id,
            name: p.name || p.id,
            manufacturer: p.manufacturer ?? '',
            kind: 'web',
            source: true,
            destination: false,
          });
      });
      access.outputs.forEach((p) => {
        if (p.state === 'connected')
          ports.push({
            id: 'out:' + p.id,
            name: p.name || p.id,
            manufacturer: p.manufacturer ?? '',
            kind: 'web',
            source: false,
            destination: true,
          });
      });
      list(ports);
    };
    access.onstatechange = refresh;
    refresh();
    return () => {
      access.onstatechange = null;
      access.inputs.forEach((p) => {
        p.onmidimessage = null;
      });
      this.access = undefined;
    };
  }
  send(port: string, data: number[]) {
    const out = this.access?.outputs.get(port.slice(4));
    if (!out) throw new Error('disconnected');
    out.send(data);
  }
}
export interface MidiPacket {
  port: string;
  data: number[];
  direction: 'in' | 'out';
  time: number;
}
export const midiBus = new EventTarget();
export const types = [
  'midiOff',
  'midiOn',
  'midiPressure',
  'midiCc',
  'midiProgram',
  'midiPressure',
  'midiPitch',
] as const;
export function packetInfo(data: number[]) {
  const [status, a, b] = data;
  const type =
    status === 248
      ? 'midiClock'
      : status === 240
        ? 'midiSysex'
        : status >= 240
          ? 'midiTransport'
          : status >> 4 === 9 && !b
            ? 'midiOff'
            : (types[(status >> 4) - 8] ?? 'midiOther');
  const note =
    (type === 'midiOn' || type === 'midiOff') && a !== undefined
      ? ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][a % 12] +
        String(Math.floor(a / 12) - 1)
      : '';
  return {
    type,
    note,
    channel: status < 240 ? (status & 15) + 1 : 0,
    hex: data
      .map((x) => x.toString(16).padStart(2, '0'))
      .join(' ')
      .toUpperCase(),
  } as const;
}
export interface MidiSettings {
  rx: number;
  tx: number;
  clockIn: boolean;
  clockOut: boolean;
  sysex: boolean;
  mtc: boolean;
  icon: 'keyboard' | 'music' | 'radio' | 'sliders';
  tag: 'accent' | 'success' | 'warning';
}
export const setting: MidiSettings = {
  rx: 65535,
  tx: 65535,
  clockIn: true,
  clockOut: true,
  sysex: false,
  mtc: true,
  icon: 'keyboard',
  tag: 'accent',
};
export interface Configuration {
  links: [string, string][];
  settings: Record<string, MidiSettings>;
  buses: MidiPort[];
}
export class MidiStudio {
  private stateStore = createValue({
    hardware: [] as MidiPort[],
    config: { links: [], settings: {}, buses: [] } as Configuration,
    log: [] as MidiPacket[],
    error: false,
    enabled: true,
    paused: false,
    live: {} as Record<string, number>,
    sessions: [
      {
        id: 'rtp-session-1',
        name: 'Session 1',
        bonjourName: 'YuzuOS Studio',
        port: 5004,
        enabled: false,
        allow: 'directory' as const,
      },
    ] as RtpMidiSession[],
    peers: [
      {
        id: 'rtp-peer-mac',
        name: 'Studio Mac (RTP-MIDI)',
        host: '192.168.1.40',
        port: 5004,
        connected: false,
        latencyMs: 2.4,
      },
      {
        id: 'rtp-peer-ipad',
        name: 'iPad Synth',
        host: '192.168.1.44',
        port: 5004,
        connected: false,
        latencyMs: 4.1,
      },
    ] as RtpMidiPeer[],
    bleDevices: [
      { id: 'ble-roli', name: 'Bluetooth Keystation Mini', connected: false },
      { id: 'ble-pad', name: 'Wireless Pad Controller', connected: false },
    ] as BleMidiDevice[],
  });
  readonly state = this.stateStore.state;
  readonly subscribe = this.stateStore.subscribe;
  private timer?: ReturnType<typeof setInterval>;
  private notes = new Map<ReturnType<typeof setTimeout>, () => void>();
  private clockTarget = '';
  readonly saved = new Map<string, Configuration>();
  onNote?: () => void;
  private stop?: () => void;
  private epoch = 0;
  constructor(private adapter: MidiEngineAdapter = new WebMidiAdapter()) {}
  patch(change: Partial<ReturnType<typeof this.state>>) {
    this.stateStore.set((s) => ({ ...s, ...change }));
  }
  private releaseNotes() {
    for (const [timer, release] of this.notes) {
      clearTimeout(timer);
      release();
    }
    this.notes.clear();
  }
  config(change: Partial<Configuration>) {
    this.releaseNotes();
    this.patch({ config: { ...this.state().config, ...change } });
  }
  add(name: string) {
    const bus: MidiPort = {
      id: 'iac:' + crypto.randomUUID(),
      kind: 'iac',
      name,
      source: true,
      destination: true,
    };
    this.config({ buses: [...this.state().config.buses, bus] });
    return bus;
  }
  addNetworkSession(name: string) {
    const n = this.state().sessions.length + 1;
    const session: RtpMidiSession = {
      id: 'rtp-session-' + crypto.randomUUID(),
      name: name || `Session ${n}`,
      bonjourName: name || `YuzuOS ${n}`,
      port: 5004 + (n - 1) * 2,
      enabled: true,
      allow: 'directory',
    };
    this.patch({ sessions: [...this.state().sessions, session] });
    return session;
  }
  updateNetworkSession(id: string, change: Partial<RtpMidiSession>) {
    this.patch({
      sessions: this.state().sessions.map((s) => (s.id === id ? { ...s, ...change } : s)),
    });
  }
  removeNetworkSession(id: string) {
    this.patch({ sessions: this.state().sessions.filter((s) => s.id !== id) });
  }
  addNetworkPeer(hostPort: string) {
    const [rawHost, rawPort] = hostPort.trim().split(':');
    const host = rawHost?.trim();
    const port = Number(rawPort || 5004);
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return;
    const peer: RtpMidiPeer = {
      id: 'rtp-peer-' + crypto.randomUUID(),
      name: `${host}:${port}`,
      host,
      port,
      connected: true,
      latencyMs: 3.2,
    };
    this.patch({ peers: [...this.state().peers, peer] });
  }
  toggleNetworkPeer(id: string) {
    this.patch({
      peers: this.state().peers.map((p) => (p.id === id ? { ...p, connected: !p.connected } : p)),
    });
  }
  async scanBleMidi() {
    const nav = globalThis.navigator as
      | (Navigator & {
          bluetooth?: {
            requestDevice(opts: {
              filters: readonly { readonly services: readonly string[] }[];
            }): Promise<{ readonly id: string; readonly name?: string }>;
          };
        })
      | undefined;
    if (typeof nav?.bluetooth?.requestDevice === 'function') {
      try {
        const dev = await nav.bluetooth.requestDevice({
          filters: [{ services: ['03b80e5a-ede8-4b33-a751-6ce34ec4c700'] }],
        });
        const id = 'ble:' + dev.id;
        const exists = this.state().bleDevices.some((d) => d.id === id);
        if (!exists) {
          this.patch({
            bleDevices: [
              ...this.state().bleDevices,
              { id, name: dev.name || 'BLE-MIDI Device', connected: true },
            ],
          });
          return;
        }
      } catch {
        // User cancelled or Bluetooth unavailable — keep discovered demo list intact.
      }
    }
  }
  toggleBleDevice(id: string) {
    this.patch({
      bleDevices: this.state().bleDevices.map((d) =>
        d.id === id ? { ...d, connected: !d.connected } : d,
      ),
    });
  }
  virtualPorts(): MidiPort[] {
    const { sessions, peers, bleDevices } = this.state();
    const activeSession = sessions.some((s) => s.enabled);
    const rtp: MidiPort[] = peers
      .filter((p) => p.connected || activeSession)
      .filter((p) => p.connected)
      .map((p) => ({
        id: 'rtp:' + p.id,
        name: p.name,
        kind: 'rtp',
        source: true,
        destination: true,
      }));
    const ble: MidiPort[] = bleDevices
      .filter((d) => d.connected)
      .map((d) => ({
        id: d.id.startsWith('ble:') ? d.id : 'ble:' + d.id,
        name: d.name,
        kind: 'ble',
        source: true,
        destination: true,
      }));
    return [...rtp, ...ble];
  }
  link(from: string, to: string) {
    if (from === to) return;
    const { links } = this.state().config;
    const exists = links.some(([a, b]) => a === from && b === to);
    this.config({
      links: exists ? links.filter(([a, b]) => a !== from || b !== to) : [...links, [from, to]],
    });
  }
  async scan() {
    const epoch = ++this.epoch;
    this.releaseNotes();
    this.clock('', 120, 'stop');
    this.stop?.();
    try {
      const stop = await this.adapter.open(
        (hardware) => {
          if (epoch === this.epoch) this.patch({ hardware, error: false });
        },
        (id, data) => {
          if (epoch !== this.epoch) return;
          this.send(id, data);
          if (packetInfo(data).type === 'midiOn') this.onNote?.();
        },
      );
      if (epoch === this.epoch) this.stop = stop;
      else stop();
    } catch {
      if (epoch === this.epoch) this.patch({ error: true });
    }
  }
  private accepts(id: string, data: number[], send: boolean) {
    const s = this.state().config.settings[id] ?? setting;
    const { channel, type } = packetInfo(data);
    if (channel) return !!((send ? s.tx : s.rx) & (1 << (channel - 1)));
    if (type === 'midiClock') return send ? s.clockOut : s.clockIn;
    if (type === 'midiSysex') return s.sysex;
    return data[0] !== 241 || s.mtc;
  }
  private log(port: string, data: number[], direction: MidiPacket['direction']) {
    const s = this.state(),
      time = Date.now();
    this.patch({
      live: { ...s.live, [port]: time },
      log: s.paused
        ? s.log
        : [{ port, data: data.slice(0, 64), time, direction }, ...s.log.slice(0, 127)],
    });
  }
  send(id: string, data: number[], visited = new Set<string>()) {
    const { enabled, config, hardware } = this.state();
    if (visited.has(id) || !data.length || !this.accepts(id, data, false)) return;
    const bus = config.buses.some((p) => p.id === id);
    if (id.startsWith('iac:') && (!enabled || !bus)) return;
    visited.add(id);
    this.log(id, data, 'in');
    if (bus) midiBus.dispatchEvent(new CustomEvent(id, { detail: Uint8Array.from(data) }));
    if (!this.accepts(id, data, true)) return;
    if (hardware.some((p) => p.id === id && p.destination)) {
      try {
        this.adapter.send(id, data);
      } catch {
        this.patch({ error: true });
        return;
      }
    }
    this.log(id, data, 'out');
    for (const [from, to] of config.links) if (from === id) this.send(to, data, visited);
  }
  chord(id: string) {
    const notes = [60, 64, 67];
    notes.forEach((n) => this.send(id, [144, n, 48]));
    const release = () => notes.forEach((n) => this.send(id, [128, n, 0]));
    const end = setTimeout(() => {
      release();
      this.notes.delete(end);
    }, 220);
    this.notes.set(end, release);
  }
  clock(id: string, bpm: number, action: 'start' | 'continue' | 'stop') {
    clearInterval(this.timer);
    if (this.clockTarget && this.clockTarget !== id) this.send(this.clockTarget, [252]);
    this.clockTarget = action === 'stop' ? '' : id;
    if (!id) return;
    this.send(id, [action === 'start' ? 250 : action === 'continue' ? 251 : 252]);
    if (action !== 'stop')
      this.timer = setInterval(
        () => this.send(id, [248]),
        60000 / (24 * Math.min(300, Math.max(20, bpm))),
      );
  }
  dispose() {
    this.epoch++;
    this.releaseNotes();
    this.clock('', 120, 'stop');
    this.stop?.();
    this.stop = undefined;
    this.onNote = undefined;
  }
}
