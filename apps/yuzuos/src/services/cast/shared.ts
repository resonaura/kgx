/* SPDX-License-Identifier: Apache-2.0 */

import {
  createValue,
  initialCast,
  type CastPort,
  type CastState,
  type SoundPort,
  validMedia,
} from '@kgx/desktop';
import type { IpcService, Plain } from '@kgx/yuzu-host';
import type { SoundState } from '@kgx/shell';
import { appIdOf } from '../../programs/names.js';
import { fields, text } from '../bus.js';

const topic = 'yuzu.audio.v1';
const shell = 'shell';
type Report = (message: string) => void;
type Shared = { cast: CastPort; sound: SoundPort };
function message(value: object): Plain {
  return JSON.parse(JSON.stringify(value));
}

export function dispatch({ cast, sound }: Shared, data: Plain) {
  const { op, id, mode, opt, route, add, url, title, action, value, purpose } = fields(data);
  const protocol = route === 'airplay' || route === 'cast' ? route : undefined;
  if (op === 'level' && typeof value === 'number' && Number.isFinite(value))
    sound.setVolume(Math.min(100, Math.max(0, value)));
  if (op === 'mute' && typeof value === 'boolean') sound.mute(value);
  if (op === 'stop' && (purpose === 'screen' || purpose === 'audio' || purpose === 'media'))
    cast.stop(purpose, text(id) || undefined);
  if (op === 'receiver') {
    const r = fields(fields(data).receiver);
    cast.setReceiver({
      ...(typeof r.airplayEnabled === 'boolean' ? { airplayEnabled: r.airplayEnabled } : {}),
      ...(r.allowFor === 'current_user' ||
      r.allowFor === 'same_network' ||
      r.allowFor === 'everyone'
        ? { allowFor: r.allowFor }
        : {}),
      ...(typeof r.requirePassword === 'boolean' ? { requirePassword: r.requirePassword } : {}),
      ...(typeof r.password === 'string' ? { password: r.password.slice(0, 128) } : {}),
      ...(typeof r.castEnabled === 'boolean' ? { castEnabled: r.castEnabled } : {}),
    });
    return;
  }
  if (typeof id !== 'string' || !id) return;
  if (op === 'local' && sound.state().outputs.some((o) => o.id === id)) cast.local(id);
  if (op === 'group') cast.group(id);
  if (!cast.state().devices.some((d) => d.id === id)) return;
  if (op === 'screen')
    cast.screen(
      id,
      mode === 'extend' ? 'extend' : 'mirror',
      protocol,
      opt === 'receiver' ? 'receiver' : 'builtin',
    );
  if (op === 'audio') cast.audio(id, protocol, add === true);
  if (op === 'media') {
    const item = { url: text(url), title: text(title).slice(0, 512) };
    if (validMedia(item)) cast.castMedia(id, item, protocol);
  }
  if (op === 'control' && (purpose === 'screen' || purpose === 'media' || purpose === 'audio')) {
    if (action === 'play' || action === 'pause') cast.control(id, purpose, { action });
    if ((action === 'volume' || action === 'seek') && typeof value === 'number')
      cast.control(id, purpose, { action, value });
  }
}
/** The authenticated link supplies sender names. No credentials or media URLs in snapshots. */
export function offerAudio(ipc: IpcService, cast: CastPort, sound: SoundPort, report: Report) {
  const clients = new Set<string>();
  const tell = (to: string) => {
    const { media, pairing: _pairing, ...rest } = cast.state();
    const data = message({
      sound: sound.state(),
      cast: { ...rest, media: media && { ...media, media: undefined } },
    });
    void ipc
      .send(to, topic, data)
      .then((sent) => {
        if (!sent) clients.delete(to);
      })
      .catch(() => report('Audio client disconnected'));
  };
  const notify = () => clients.forEach(tell);
  const leave = ipc.on(topic, ({ from, data }) => {
    if (from !== appIdOf('settings') && from !== appIdOf('audio')) return;
    if (data === 'read') {
      clients.add(from);
      tell(from);
    } else if (data === 'close') clients.delete(from);
    else if (clients.has(from)) dispatch({ cast, sound }, data);
  });
  const stops = [leave, cast.subscribe(notify), sound.subscribe(notify)];
  return () => stops.forEach((stop) => stop());
}
function snapshot(input: unknown): input is { cast: CastState; sound: SoundState } {
  const { cast, sound } = fields(input);
  const { source, devices, audio, groups, missing } = fields(cast);
  const { outputs, volume } = fields(sound);
  return (
    source === 'linux' &&
    typeof volume === 'number' &&
    [devices, audio, groups, missing, outputs].every(Array.isArray)
  );
}
export function borrowAudio(ipc: IpcService, report: Report) {
  const state = createValue(initialCast);
  const output = createValue<SoundState>({
    outputs: [],
    volume: 0,
    muted: false,
    available: false,
  });
  const failed = () => {
    state.set((s) => ({ ...s, scanning: false, missing: ['YuzuOS'] }));
    report('Audio service unavailable');
  };
  const send = (arg: object | string) => {
    void ipc
      .send(shell, topic, typeof arg === 'string' ? arg : message(arg))
      .then((ok) => {
        if (!ok) failed();
      })
      .catch(failed);
  };
  const leave = ipc.on(topic, ({ from, data }) => {
    if (from !== shell || !snapshot(data)) return;
    output.set(() => data.sound);
    state.set(() => data.cast);
  });
  const local = (id: string) => send({ op: 'local', id });
  const sound: SoundPort = {
    state: output.state,
    subscribe: output.subscribe,
    select: local,
    mute: (value) => send({ op: 'mute', value }),
    setVolume: (value) => send({ op: 'level', value }),
  };
  const cast: CastPort = {
    state: state.state,
    subscribe: state.subscribe,
    local,
    group: (id) => send({ op: 'group', id }),
    setReceiver: (receiver) => send({ op: 'receiver', receiver }),
    screen: (id, mode, route, opt) => send({ op: 'screen', id, mode, route, opt }),
    audio: (id, route, add) => send({ op: 'audio', id, route, add }),
    stop: (purpose, id) => send({ op: 'stop', purpose, id }),
    control: (id, purpose, control) => send({ op: 'control', id, purpose, ...control }),
    castMedia: (id, item, route) =>
      send({ op: 'media', id, url: item.url, title: item.title, route }),
    pin: () => {
      throw new Error('Pair in the shell');
    },
  };
  send('read');
  return {
    cast,
    sound,
    stop() {
      leave();
      send('close');
    },
  };
}
