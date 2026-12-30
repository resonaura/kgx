/* SPDX-License-Identifier: Apache-2.0 */

import {
  addressOf,
  type ServiceRecord,
  type AirPlayEndpoint,
  type CastEndpoint,
} from './discovery.js';
import type {
  CastAdapter,
  CastTransportProvider,
  Connection,
  Discovery,
  StreamEvents,
  TransportControl,
  ConnectResult,
} from './transport.js';

export function demoRecords(): ServiceRecord[] {
  function record(
    n: number,
    type: ServiceRecord['type'],
    name: string,
    txt: Record<string, string>,
  ): ServiceRecord {
    const mac = '0200000000' + n;
    const cast = type === '_googlecast._tcp',
      raop = type === '_raop._tcp';
    return {
      type,
      name: raop ? mac + '@' + name : name,
      host: 'room-' + n + '.local',
      ipAddress: '192.168.1.' + n,
      port: cast ? 8009 : raop ? 5000 : 7000,
      txt: cast
        ? { id: 'cast-' + n, fn: name, ...txt }
        : raop
          ? { cn: '0,1,2', ...txt }
          : { deviceid: mac, features: '0x281,0x100', ...txt },
    };
  }
  return [
    record(21, '_airplay._tcp', 'Living Room OLED TV', { model: 'LGwebOSTV' }),
    record(21, '_googlecast._tcp', 'Living Room OLED TV (Cast)', { md: 'LG OLED C4', ca: '5' }),
    record(22, '_airplay._tcp', 'Bedroom Apple TV 4K', { model: 'AppleTV14,1', flags: '0x8' }),
    record(23, '_googlecast._tcp', 'Kitchen Nest Hub', { md: 'Google Nest Hub', ca: '5' }),
    record(24, '_airplay._tcp', 'Studio HomePod', {
      model: 'AudioAccessory6,1',
      features: '0x200,0x100',
    }),
    record(24, '_raop._tcp', 'Studio HomePod', { am: 'AudioAccessory6,1' }),
    record(25, '_raop._tcp', 'Office Sonos Beam', { am: 'Sonos Beam' }),
    record(25, '_googlecast._tcp', 'Office Sonos Beam', { md: 'Sonos Beam', ca: '4' }),
    record(23, '_googlecast._tcp', 'Whole Home Speakers', {
      id: 'whole',
      md: 'Google Cast Group',
      ca: '36',
    }),
  ];
}
export class WebDemoCastAdapter implements CastAdapter, CastTransportProvider {
  airplay = this;
  cast = this;
  private emit?: (discovery: Discovery) => void;
  private online = true;
  private extra = false;
  private paired = new Set<string>();
  watch(emit: (discovery: Discovery) => void) {
    this.emit = emit;
    this.publish();
    return () => {
      this.emit = undefined;
    };
  }
  private publish() {
    const records = this.online
      ? [
          ...demoRecords(),
          ...(this.extra
            ? [
                {
                  type: '_airplay._tcp' as const,
                  name: 'Studio MacBook Pro',
                  host: 'studio-mbp.local',
                  ipAddress: '192.168.1.29',
                  port: 7000,
                  txt: {
                    deviceid: '020000000029',
                    model: 'MacBookPro18,1',
                    features: '0x281,0x100',
                  },
                },
              ]
            : []),
        ]
      : [];
    this.emit?.({
      source: 'demo',
      records,
      scanning: false,
      receiverBackends: ['YuzuOS Virtual Receiver'],
    });
  }
  demoNetwork(on: boolean) {
    this.online = on;
    this.publish();
  }
  toggleExtraDemo(on: boolean) {
    this.extra = on;
    this.publish();
  }
  applyReceiver(state: { airplayEnabled: boolean; castEnabled: boolean }) {
    return state.airplayEnabled || state.castEnabled ? 'YuzuOS Virtual Receiver' : undefined;
  }
  async connect(
    endpoint: AirPlayEndpoint | CastEndpoint,
    s: Connection,
    events: StreamEvents,
    signal: AbortSignal,
    pin?: string,
  ): Promise<ConnectResult> {
    if (endpoint.protocol === 'airplay' && endpoint.pin && !this.paired.has(endpoint.id)) {
      if (pin === undefined) return 'pin';
      if (pin !== '1234') return 'wrong';
      this.paired.add(endpoint.id);
    }
    await new Promise((resolve) => setTimeout(resolve, 240));
    if (signal.aborted || !this.online) return 'unavailable';
    let playing = true,
      position = 0;
    const timer = s.media
      ? setInterval(() => {
          if (!playing) return;
          position++;
          if (s.media?.duration && position >= s.media.duration) playing = false;
          events.status({ playing, position });
        }, 1000)
      : undefined;
    return {
      stop: () => clearInterval(timer),
      async control(c) {
        if (c.action === 'volume') events.status({ volume: c.value });
        else if (c.action === 'seek') events.status({ position: (position = c.value) });
        else events.status({ playing: (playing = c.action === 'play') });
      },
    };
  }
}

export function isRecord(value: unknown): value is ServiceRecord {
  if (!value || typeof value !== 'object') return false;
  const { ipAddress, port, type, txt, name, host, mac, subnet } = value as Partial<ServiceRecord>;
  return (
    typeof ipAddress === 'string' &&
    !!addressOf(ipAddress) &&
    typeof port === 'number' &&
    Number.isInteger(port) &&
    port > 0 &&
    port <= 65535 &&
    typeof type === 'string' &&
    ['_airplay._tcp', '_raop._tcp', '_googlecast._tcp'].includes(type) &&
    typeof name === 'string' &&
    typeof host === 'string' &&
    (mac === undefined || typeof mac === 'string') &&
    (subnet === undefined || typeof subnet === 'string') &&
    !!txt &&
    typeof txt === 'object' &&
    Object.values(txt).every((v) => typeof v === 'string' && v.length <= 1024)
  );
}

/** Opt in with a loopback URL. No credentials, arbitrary origins or LAN sockets. */
export class CompanionBridge implements CastAdapter, CastTransportProvider {
  airplay = this;
  cast = this;
  private demo = new WebDemoCastAdapter();
  private socket?: WebSocket;
  private serial = 0;
  private sessions = new Map<number, { events: StreamEvents; reply: (r: ConnectResult) => void }>();
  constructor(private readonly address: string) {}
  demoNetwork(on: boolean) {
    this.demo.demoNetwork(on);
  }
  toggleExtraDemo(on: boolean) {
    this.demo.toggleExtraDemo(on);
  }
  applyReceiver(state: { airplayEnabled: boolean; castEnabled: boolean }) {
    return this.demo.applyReceiver(state);
  }
  watch(emit: (d: Discovery) => void) {
    let ws: WebSocket;
    try {
      const url = new URL(this.address);
      if (
        !['ws:', 'wss:'].includes(url.protocol) ||
        !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname) ||
        url.username ||
        url.password
      )
        throw new Error('loopback only');
      ws = new WebSocket(url);
    } catch {
      return this.demo.watch(emit);
    }
    let closed = false,
      off: (() => void) | undefined;
    const fallback = () => {
      if (closed || off) return;
      this.socket = undefined;
      ws.close();
      for (const { events, reply } of this.sessions.values()) {
        reply('unavailable');
        events.disconnected();
      }
      this.sessions.clear();
      emit({ source: 'companion', records: [], scanning: false });
      off = this.demo.watch(emit);
    };
    const timeout = setTimeout(fallback, 1500);
    ws.onclose = fallback;
    ws.onerror = fallback;
    ws.onopen = () => ws.send(JSON.stringify({ action: 'discover', version: 1 }));
    ws.onmessage = ({ data }) => {
      if (closed || off || typeof data !== 'string' || data.length > 262144) return;
      let m: Record<string, unknown>;
      try {
        m = JSON.parse(data);
      } catch {
        return;
      }
      if (!m || typeof m !== 'object') return;
      if (Array.isArray(m.records) && m.records.length <= 256 && m.records.every(isRecord)) {
        clearTimeout(timeout);
        this.socket = ws;
        emit({ records: m.records, source: 'companion', scanning: false });
        return;
      }
      const id = Number(m.request),
        entry = this.sessions.get(id);
      if (!entry) return;
      const send = (command: TransportControl | { action: 'stop' }) =>
        ws.send(JSON.stringify({ request: id, ...command }));
      if (m.result === 'ready')
        entry.reply({
          control: async (c) => send(c),
          stop: () => {
            this.sessions.delete(id);
            if (ws.readyState === 1) send({ action: 'stop' });
          },
        });
      else if (m.result === 'pin' || m.result === 'wrong' || m.result === 'unavailable') {
        this.sessions.delete(id);
        entry.reply(m.result);
      } else if (m.result === 'closed') {
        this.sessions.delete(id);
        entry.reply('unavailable');
        entry.events.disconnected();
      } else if (m.result === 'status')
        entry.events.status({
          playing: typeof m.playing === 'boolean' ? m.playing : undefined,
          position: typeof m.position === 'number' ? m.position : undefined,
          volume: typeof m.volume === 'number' ? m.volume : undefined,
        });
    };
    return () => {
      closed = true;
      clearTimeout(timeout);
      off?.();
      ws.close();
      this.socket = undefined;
      this.sessions.clear();
    };
  }
  connect(
    endpoint: AirPlayEndpoint | CastEndpoint,
    session: Connection,
    events: StreamEvents,
    signal: AbortSignal,
    pin?: string,
  ) {
    const ws = this.socket;
    if (!ws) return this.demo.connect(endpoint, session, events, signal, pin);
    const request = ++this.serial;
    return new Promise<ConnectResult>((resolve) => {
      const cancel = () => {
        if (this.sessions.delete(request) && ws.readyState === 1)
          ws.send(JSON.stringify({ request, action: 'stop' }));
        reply('unavailable');
      };
      const timer = setTimeout(cancel, 30000);
      const reply = (value: ConnectResult) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        resolve(value);
      };
      this.sessions.set(request, { events, reply });
      signal.addEventListener('abort', cancel, { once: true });
      ws.send(JSON.stringify({ request, action: 'connect', endpoint: endpoint.id, session, pin }));
    });
  }
}
