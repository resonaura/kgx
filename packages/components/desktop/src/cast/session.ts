/* SPDX-License-Identifier: Apache-2.0 */

import { createValue } from '../core/value.js';
import type { Port, SoundPort } from '../core/ports.js';
import type { ServiceRecord } from './discovery.js';
import {
  CastDeviceRegistry,
  parseService,
  type Protocol,
  type Purpose,
  type UnifiedCastDevice,
} from './discovery.js';
import {
  initialReceiver,
  validMedia,
  type Backend,
  type CastAdapter,
  type CastStream,
  type Connection,
  type DisplayUse,
  type MediaItem,
  type Optimize,
  type ReceiverState,
  type StreamEvents,
  type TransportControl,
} from './transport.js';

export interface ScreenCastSessionManager {
  screen(id: string, mode?: DisplayUse, protocol?: Protocol, optimize?: Optimize): void;
}
export interface WirelessAudioRouter {
  audio(id: string, protocol?: Protocol, add?: boolean): void;
  local(id: string): void;
}
export interface SystemCastMediaAPI {
  castMedia(id: string, item: MediaItem, protocol?: Protocol): void;
  control(id: string, purpose: Purpose, command: TransportControl): void;
}
export interface CastState {
  source: Backend;
  scanning: boolean;
  missing: string[];
  devices: UnifiedCastDevice[];
  screen?: Connection;
  audio: Connection[];
  media?: Connection & { playing: boolean; position: number };
  pairing?: Connection & { errors: number };
  error?: string;
  /** The device of `error` lets only its own person in. */
  /** What is known of the reason. */
  trouble?: 'refused' | 'guarded';
  output?: string;
  groups: { id: string; name: string }[];
  receiver: ReceiverState;
  extraDemo?: boolean;
}
export const initialCast: CastState = {
  source: 'linux',
  scanning: true,
  devices: [],
  audio: [],
  missing: [],
  groups: [],
  receiver: initialReceiver,
};
export interface CastPort
  extends Port<CastState>, ScreenCastSessionManager, WirelessAudioRouter, SystemCastMediaAPI {
  stop(purpose: Purpose, id?: string): void;
  pin(code?: string): void;
  group(id: string): void;
  setReceiver(change: Partial<ReceiverState>): void;
  /** Whether receivers of AirPlay are there at all. */
  useAirPlay?(on: boolean): void;
  demoNetwork?(on: boolean): void;
  toggleExtraDemo?(on: boolean): void;
}
type Found = Parameters<Parameters<CastAdapter['watch']>[0]>[0];
const isAirPlay = (record: ServiceRecord) => parseService(record).protocol === 'airplay';
type Active = {
  request: Connection;
  abort: AbortController;
  stream?: CastStream;
  answer?: (v: string | undefined) => void;
};
export class CastSessions implements CastPort {
  private store = createValue(initialCast);
  readonly state = this.store.state;
  readonly subscribe = this.store.subscribe;
  private registry = new CastDeviceRegistry();
  private connections = new Set<Active>();
  private found?: Found;
  private airplay = true;
  private patch(change: Partial<CastState>) {
    const state = { ...this.state(), ...change };
    state.devices = state.devices.map((d) => {
      const pending = [...this.connections].some((c) => !c.stream && c.request.id === d.id);
      const status =
        state.pairing?.id === d.id
          ? 'pairing_required'
          : pending
            ? 'connecting'
            : state.error === d.id
              ? 'error'
              : state.screen?.id === d.id
                ? state.screen.mode === 'extend'
                  ? 'extending'
                  : 'mirroring'
                : state.audio.some((s) => s.id === d.id) || state.media?.id === d.id
                  ? 'playing_audio'
                  : 'available';
      return d.status === status ? d : { ...d, status };
    });
    this.store.set(() => state);
  }
  constructor(
    private adapter: CastAdapter,
    readonly sound: SoundPort,
    private virtual?: (device?: UnifiedCastDevice) => void,
  ) {}
  start() {
    const leave = this.adapter.watch((found) => {
      this.found = found;
      this.take(found);
    });
    return () => {
      leave();
      for (const c of this.connections) this.drop(c);
      this.patch({ pairing: undefined });
    };
  }
  useAirPlay(on: boolean) {
    if (this.airplay === on) return;
    this.airplay = on;
    if (this.found) this.take(this.found);
    if (!on && this.state().receiver.airplayEnabled) this.setReceiver({ airplayEnabled: false });
  }
  private take({ source, scanning, records, missing = [], receiverBackends }: Found) {
    const wanted = this.airplay ? records : records.filter((r) => !isAirPlay(r));
    const devices = this.registry.ingest(wanted).map((d) => {
      const old = this.device(d.id);
      return { ...d, volume: old?.volume ?? 0.55, isMuted: old?.isMuted ?? false };
    });
    const present = (s: Connection) =>
      devices.some((d) => d.id === s.id && d.endpoints[s.protocol]);
    for (const c of this.connections) if (!present(c.request)) this.drop(c);
    const { pairing, error, receiver } = this.state();
    this.patch({
      devices,
      source,
      scanning,
      missing,
      ...(receiverBackends ? { receiver: { ...receiver, backends: receiverBackends } } : {}),
      pairing: pairing && present(pairing) ? pairing : undefined,
      error: devices.some((d) => d.id === error) ? error : undefined,
    });
  }
  private device(id: string) {
    return this.state().devices.find((d) => d.id === id);
  }
  private drop(c: Active) {
    if (!this.connections.delete(c)) return;
    c.answer?.(undefined);
    c.abort.abort();
    c.stream?.stop();
    if (c.answer) this.patch({ pairing: undefined });
    const { purpose, id } = c.request;
    if (purpose === 'screen') {
      this.virtual?.();
      this.patch({ screen: undefined });
    }
    if (purpose === 'media') this.patch({ media: undefined });
    if (purpose === 'audio') this.patch({ audio: this.state().audio.filter((s) => s.id !== id) });
  }
  stop(purpose: Purpose, id?: string) {
    const match = (s: Connection) => s.purpose === purpose && (!id || id === s.id);
    for (const c of this.connections) if (match(c.request)) this.drop(c);
    const { pairing } = this.state();
    if (pairing && match(pairing)) this.patch({ pairing: undefined });
    if (purpose === 'audio' && !id) this.patch({ output: undefined });
  }
  private async open(s: Connection, pin?: string, errors = 0) {
    const { id, protocol, purpose } = s,
      d = this.device(id),
      e = d?.endpoints[protocol];
    if (
      !d ||
      !e ||
      !(purpose === 'media'
        ? s.media && validMedia(s.media) && (e.video || (s.media.kind === 'audio' && e.audio))
        : e[purpose])
    ) {
      this.patch({ error: id });
      return;
    }
    const pending = this.state().pairing;
    if (pending) this.stop(pending.purpose, pending.id);
    this.stop(purpose, purpose === 'audio' ? id : undefined);
    const c: Active = { request: s, abort: new AbortController() };
    this.connections.add(c);
    this.patch({ pairing: undefined, error: undefined, trouble: undefined });
    const disconnected = () => {
      if (!this.connections.has(c)) return;
      this.drop(c);
      this.patch({ error: id });
    };
    const events: StreamEvents = {
      disconnected,
      requestPin: () =>
        new Promise((resolve) => {
          if (!this.connections.has(c) || this.state().pairing) {
            resolve(undefined);
            return;
          }
          c.answer = resolve;
          this.patch({ pairing: { ...s, errors } });
        }),
      status: ({ playing, position, volume }) => {
        if (!this.connections.has(c)) return;
        const { devices, media } = this.state();
        if (volume !== undefined && Number.isFinite(volume))
          this.patch({
            devices: devices.map((d) =>
              d.id === id
                ? { ...d, volume: Math.min(1, Math.max(0, volume)), isMuted: volume === 0 }
                : d,
            ),
          });
        if (purpose === 'media' && media?.id === id)
          this.patch({
            media: {
              ...media,
              playing: playing ?? media.playing,
              position: position ?? media.position,
            },
          });
      },
    };
    try {
      const result = await (e.protocol === 'cast'
        ? this.adapter.cast.connect(e, s, events, c.abort.signal, pin)
        : this.adapter.airplay.connect(e, s, events, c.abort.signal, pin));
      if (!this.connections.has(c)) {
        if (typeof result !== 'string') result.stop();
        return;
      }
      if (typeof result === 'string') {
        this.connections.delete(c);
        if (result === 'unavailable') this.patch({ error: id });
        else if (result === 'refused' || result === 'guarded')
          this.patch({ error: id, trouble: result });
        else this.patch({ pairing: { ...s, errors: errors + Number(result === 'wrong') } });
        return;
      }
      c.stream = result;
      if (purpose === 'screen') {
        if (s.mode === 'extend') this.virtual?.(d);
        this.patch({ screen: s });
      } else if (purpose === 'media') this.patch({ media: { ...s, position: 0, playing: true } });
      else this.patch({ audio: [...this.state().audio, s] });
    } catch {
      disconnected();
    }
  }
  pin(code?: string) {
    const p = this.state().pairing;
    if (!p) return;
    if (code === undefined) {
      this.stop(p.purpose, p.id);
      return;
    }
    const c = [...this.connections].find(
      (c) => c.request.id === p.id && c.request.purpose === p.purpose && c.answer,
    );
    if (c?.answer && /^\d{4}$/.test(code)) {
      c.answer(code);
      c.answer = undefined;
      this.patch({ pairing: undefined });
      return;
    }
    if (/^\d{4}$/.test(code)) void this.open(p, code, p.errors);
  }
  screen(
    id: string,
    mode: DisplayUse = 'mirror',
    protocol?: Protocol,
    optimize: Optimize = 'builtin',
  ) {
    const route = protocol ?? this.device(id)?.preferredProtocolFor.screen;
    if (route) void this.open({ id, purpose: 'screen', protocol: route, mode, optimize });
  }
  audio(id: string, protocol?: Protocol, add = false) {
    const d = this.device(id);
    const route = protocol ?? d?.preferredProtocolFor.audio;
    if (!route) return;
    if (add && this.state().audio.some((s) => s.id === id)) {
      this.stop('audio', id);
      return;
    }
    const buffered = (s: Connection) =>
      s.protocol === 'airplay' && this.device(s.id)?.endpoints.airplay?.buffered;
    if (!add || route !== 'airplay' || !d?.endpoints.airplay?.buffered) this.stop('audio');
    else
      for (const c of this.connections)
        if (c.request.purpose === 'audio' && !buffered(c.request)) this.drop(c);
    this.patch({ output: undefined });
    void this.open({ id, purpose: 'audio', protocol: route });
  }
  local(id: string) {
    this.stop('audio');
    this.sound.select(id);
  }
  setGroups(groups: CastState['groups']) {
    const output = this.state().output;
    this.patch({ groups, output: groups.some((g) => g.id === output) ? output : undefined });
  }
  group(id: string) {
    if (!this.state().groups.some((g) => g.id === id)) return;
    this.stop('audio');
    this.patch({ output: id });
  }
  castMedia(id: string, media: MediaItem, protocol?: Protocol) {
    const d = this.device(id);
    const route =
      protocol ??
      (media.kind === 'audio' ? d?.preferredProtocolFor.audio : d?.preferredProtocolFor.media);
    if (route) void this.open({ id, purpose: 'media', media, protocol: route });
  }
  control(id: string, purpose: Purpose, command: TransportControl) {
    const active = [...this.connections].find(
      (c) => c.request.id === id && c.request.purpose === purpose,
    );
    if (!active?.stream) return;
    if (
      'value' in command &&
      (!Number.isFinite(command.value) ||
        command.value < 0 ||
        (command.action === 'volume' && command.value > 1))
    )
      return;
    void active.stream.control(command).catch(() => {
      if (this.connections.has(active)) this.patch({ error: id });
    });
  }
  setReceiver(change: Partial<ReceiverState>) {
    const next: ReceiverState = { ...this.state().receiver, ...change };
    this.patch({ receiver: next });
    if (this.adapter.applyReceiver) {
      void Promise.resolve(this.adapter.applyReceiver(next)).then((activeBackend) => {
        if (this.state().receiver.airplayEnabled === next.airplayEnabled) {
          this.patch({ receiver: { ...this.state().receiver, activeBackend } });
        }
      });
    }
  }
  demoNetwork(on: boolean) {
    if (this.state().source === 'demo') this.adapter.demoNetwork?.(on);
  }
  toggleExtraDemo(on: boolean) {
    if (this.state().source !== 'demo') return;
    this.patch({ extraDemo: on });
    this.adapter.toggleExtraDemo?.(on);
  }
}
