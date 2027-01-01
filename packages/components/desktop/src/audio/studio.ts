/* SPDX-License-Identifier: Apache-2.0 */

import type { CastPort } from '../cast/session.js';
import type { SoundPort } from '../core/ports.js';
import { createValue } from '../core/value.js';
import { AudioSyncEngine, member, room, type Alignment, type Member, type SpatialRoomScene } from './sync.js';
import {
  resolveAirPlayLatencyMs,
  resolveCastLatencyMs,
  resolveSinkLatency,
  type LatencySource,
} from './latency.js';
import { WebAudioEngine, defaults, unity, type Mix, type Strip } from './engine.js';

export const kinds = ['aggregate', 'group', 'center', 'loopback'] as const;
export type Kind = (typeof kinds)[number];
export interface Profile {
  id: string;
  name: string;
  kind: Kind;
  members: Member[];
  master: string;
  scene: SpatialRoomScene;
}
export interface Device {
  id: string;
  name: string;
  inputs: number;
  outputs: number;
  latency: number;
  transport: 'wired' | 'airplay' | 'cast' | 'bt' | 'virtual';
  codec?: string;
  latencySource?: LatencySource;
  category?: import('../cast/discovery.js').CastDeviceCategory;
}
export interface Settings {
  clock: string;
  rate: number;
  format: string;
  strips: Strip[];
  layout: string;
  map: number[];
}
export const standard: Settings = {
  clock: 'internal',
  rate: 48000,
  format: 'float',
  strips: [unity, unity, unity],
  layout: '2.0',
  map: [],
};
interface StudioState {
  profiles: Profile[];
  selected: string;
  mix: Record<string, Mix>;
  settings: Record<string, Settings>;
  scenes: Record<string, Record<string, Mix>>;
  input: string;
  alerts: string;
  error: boolean;
  solo: Record<string, Member>;
}
const initial: StudioState = {
  profiles: [],
  selected: '',
  mix: {},
  settings: {},
  scenes: {},
  input: 'mic',
  alerts: '',
  error: false,
  solo: {},
};
export class MultiVendorGroupEngine {
  private store = createValue(initial);
  readonly state = this.store.state;
  readonly subscribe = this.store.subscribe;
  readonly sync = new AudioSyncEngine();
  readonly audio = new WebAudioEngine((app) => this.route(app));
  constructor(
    readonly cast: CastPort,
    readonly sound: SoundPort,
    private publish: (profiles: Profile[]) => void,
  ) {}
  start() {
    const refresh = () => this.audio.update((app) => this.route(app));
    const leave = [this.cast.subscribe(refresh), this.sound.subscribe(refresh)];
    this.audio.attach();
    return () => {
      leave.forEach((stop) => stop());
      this.audio.dispose();
    };
  }
  devices(): Device[] {
    const outputs = this.sound.state().outputs.map((o) => {
      const resolved = resolveSinkLatency({ id: o.id, name: o.name, codec: o.codec });
      const rawTransport = o.transport ?? resolved.transport;
      const transport: Device['transport'] =
        rawTransport === 'bluetooth' ? 'bt' : rawTransport;
      const latency =
        o.latencyMs !== undefined && Number.isFinite(o.latencyMs) && o.latencyMs >= 0
          ? o.latencyMs
          : resolved.ms;
      const codec = o.codec ?? resolved.codec;
      const latencySource = o.latencySource ?? resolved.source;
      return {
        id: o.id,
        name: o.name,
        inputs: 0,
        outputs: 2,
        latency,
        transport,
        ...(codec ? { codec } : {}),
        latencySource,
      };
    });
    const wireless = this.cast
      .state()
      .devices.filter((d) => d.capabilities.audioOutput)
      .map((d) => {
        const transport = d.preferredProtocolFor.audio ?? ('cast' as const);
        const resolved =
          transport === 'cast'
            ? resolveCastLatencyMs({ purpose: 'audio' })
            : resolveAirPlayLatencyMs(d.endpoints.airplay);
        return {
          id: d.id,
          name: d.name,
          category: d.category,
          transport,
          inputs: 0,
          outputs: 2,
          latency: resolved.ms,
          latencySource: resolved.source,
        };
      });
    return [
      ...outputs,
      { id: 'mic', name: 'audioMic', inputs: 1, outputs: 0, latency: 5, transport: 'wired' },
      ...wireless,
    ];
  }
  all(): Device[] {
    const list = this.devices();
    return [
      ...list,
      ...this.state().profiles.map((p) => {
        const counts = p.members.map((m) => list.find((d) => d.id === m.id));
        return {
          id: p.id,
          name: p.name,
          inputs:
            p.kind === 'loopback'
              ? 2
              : p.kind === 'aggregate'
                ? counts.reduce((sum, d) => sum + (d?.inputs ?? 0), 0)
                : 0,
          outputs:
            p.kind === 'aggregate' ? counts.reduce((sum, d) => sum + (d?.outputs ?? 0), 0) : 2,
          latency: Math.max(0, ...p.members.map((m) => m.latency)),
          transport: 'virtual' as const,
        };
      }),
    ];
  }
  patch(change: Partial<StudioState>) {
    this.store.set((s) => ({ ...s, ...change }));
    if (change.profiles) this.publish(change.profiles);
    if (change.mix || change.settings || change.profiles || change.solo || change.alerts)
      this.audio.update((app) => this.route(app));
  }
  create(kind: Kind, name: string, copy?: Profile) {
    const devices = this.devices().filter((d) => d.outputs);
    const id = 'profile-' + crypto.randomUUID();
    const members =
      copy?.members ??
      devices.slice(0, kind === 'center' ? 2 : 1).map((d, i) => member(d.id, d.latency, i));
    const p: Profile = {
      id,
      name,
      kind,
      members,
      scene: copy?.scene ?? { ...room, auto: kind === 'center' },
      master: copy?.master ?? members[0]?.id ?? '',
    };
    this.patch({ selected: id, profiles: [...this.state().profiles, p] });
    return p;
  }
  change(id: string, change: Partial<Profile>) {
    const profiles = this.state().profiles.map((p) => {
      if (id !== p.id) return p;
      const next = { ...p, ...change };
      if (!next.members.some((m) => m.id === next.master)) next.master = next.members[0]?.id ?? '';
      return next;
    });
    this.patch({ profiles });
  }
  remove(id: string) {
    const { profiles, mix } = this.state();
    const next = Object.fromEntries(
      Object.entries(mix).map(([k, m]) => [k, m.target === id ? { ...m, target: '' } : m]),
    );
    this.patch({ profiles: profiles.filter((p) => p.id !== id), selected: '', mix: next });
  }
  toggle(id: string, d: Device) {
    const p = this.state().profiles.find((p) => p.id === id);
    if (!p) return;
    const members = p.members.some((m) => m.id === d.id)
      ? p.members.filter((m) => m.id !== d.id)
      : [...p.members, member(d.id, d.latency, p.members.length)];
    this.change(id, { members });
  }
  setMix(app: string, update: Partial<Mix>) {
    const { mix } = this.state();
    this.patch({ mix: { ...mix, [app]: { ...defaults, ...mix[app], ...update } } });
  }
  setDevice(id: string, update: Partial<Settings>) {
    const { settings } = this.state();
    this.patch({ settings: { ...settings, [id]: { ...standard, ...settings[id], ...update } } });
  }
  profile(d: Device): Profile {
    return (
      this.state().profiles.find((p) => p.id === d.id) ?? {
        id: d.id,
        name: d.name,
        kind: 'group',
        members: [this.state().solo[d.id] ?? member(d.id, d.latency)],
        master: d.id,
        scene: room,
      }
    );
  }
  editMembers(p: Profile, members: Member[]) {
    if (this.state().profiles.some((g) => g.id === p.id)) this.change(p.id, { members });
    else if (members.length) this.patch({ solo: { ...this.state().solo, [p.id]: members[0] } });
  }
  /** Refreshes uncalibrated member latencies from live devices so codec/transport changes align immediately. */
  private liveMembers(members: readonly Member[], devices: readonly Device[]): Member[] {
    return members.map((m) => {
      if (m.measured !== undefined) return m;
      const live = devices.find((d) => d.id === m.id);
      return live && live.latency !== m.latency ? { ...m, latency: live.latency } : m;
    });
  }
  align(p: Profile): Alignment[] {
    return this.sync.align(this.liveMembers(p.members, this.all()), p.scene);
  }
  route(app: string) {
    const s = this.state(),
      cast = this.cast.state(),
      local = this.sound.state();
    const mix = s.mix[app] ?? defaults;
    const target = mix.target || (app === 'clock' ? s.alerts : '') || cast.output;
    const ids = target
      ? [target]
      : cast.audio.length
        ? cast.audio.map((c) => c.id)
        : local.outputs.filter((d) => d.selected).map((d) => d.id);
    const devices = this.all(),
      profile = s.profiles.find((p) => p.id === target);
    const items =
      profile?.members ??
      devices.filter((d) => ids.includes(d.id)).flatMap((d) => this.profile(d).members);
    const members = this.liveMembers(
      items.filter((m) => devices.some((d) => d.id === m.id && d.outputs)),
      devices,
    );
    const strips = (s.settings[ids[0]] ?? standard).strips;
    // Where there is an output of the system, that one has the volume already.
    const real = cast.source === 'linux';
    return {
      mix: {
        ...mix,
        muted: mix.muted || (!real && local.muted) || (!!target && !members.length),
        volume: real ? mix.volume : (mix.volume * local.volume) / 100,
      },
      members: this.sync.align(members, profile?.scene ?? room).map((m) => {
        const wireless = cast.devices.find((d) => d.id === m.id);
        return wireless ? { ...m, volume: wireless.isMuted ? 0 : wireless.volume } : m;
      }),
      strips,
    };
  }
  play(work: Promise<void>) {
    this.patch({ error: false });
    void work.catch(() => this.patch({ error: true }));
  }
}
