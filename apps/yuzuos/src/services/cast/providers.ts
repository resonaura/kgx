/* SPDX-License-Identifier: Apache-2.0 */

import { spawn, type ChildProcess } from 'node:child_process';
import {
  CastSessions,
  type ChromecastProvider,
  type CastEndpoint,
  type Connection,
  type ConnectResult,
  type ReceiverState,
  type SoundPort,
  type StreamEvents,
} from '@kgx/desktop';
import type { Compositor } from '@kgx/spaces';
import { fields, text } from '../bus.js';
import { NativeLinuxAirPlayProvider } from './airplay.js';
import { discover, run } from './avahi.js';
export { offerAudio } from './shared.js';
import { castPlaylist, nativeStream, type Report } from './capture.js';

export class NativeLinuxChromecastProvider implements ChromecastProvider {
  constructor(
    private report: Report,
    private compositor?: Compositor,
  ) {}
  async connect(
    e: CastEndpoint,
    s: Connection,
    events: StreamEvents,
    signal: AbortSignal,
  ): Promise<ConnectResult> {
    const { resources, disconnected } = nativeStream(signal, events, this.report);
    const cast = (...args: string[]) =>
      run('go-chromecast', '--addr', e.ipAddress, '--port', String(e.port), ...args);
    try {
      const url =
        s.media?.url ??
        (await castPlaylist(e.ipAddress, s, resources, disconnected, this.compositor));
      if (resources.closed) return 'unavailable';
      await cast('load', '--detach', '--transcode=false', url);
      resources.add(() => cast('stop'));
      let busy = false;
      const poll = async () => {
        if (busy || resources.closed) return;
        busy = true;
        try {
          const state = fields(JSON.parse(await cast('status', '--json')));
          const media = fields(state.media),
            level = fields(state.volume);
          if (!state.app || text(media.playerState) === 'IDLE') {
            disconnected();
            return;
          }
          events.status({
            playing: media.playerState === 'PLAYING',
            position: typeof media.currentTime === 'number' ? media.currentTime : undefined,
            volume:
              level.muted === true ? 0 : typeof level.level === 'number' ? level.level : undefined,
          });
        } catch {
          disconnected();
        } finally {
          busy = false;
        }
      };
      const timer = setInterval(() => void poll(), 1500);
      resources.add(() => clearInterval(timer));
      return {
        stop: resources.close,
        async control(c) {
          if (c.action === 'seek') await cast('seek-to', String(c.value));
          else if (c.action === 'volume') await cast('volume', String(c.value));
          else await cast(c.action === 'pause' ? 'pause' : 'unpause');
          await poll();
        },
      };
    } catch {
      resources.close();
      return 'unavailable';
    }
  }
}
export function linuxCasting(sound: SoundPort | null, report: Report, compositor?: Compositor) {
  if (process.platform !== 'linux' || !sound) return undefined;
  let receiverProc: ChildProcess | undefined;
  const stopReceiver = () => {
    if (receiverProc && receiverProc.exitCode === null) receiverProc.kill('SIGTERM');
    receiverProc = undefined;
  };
  return new CastSessions(
    {
      watch: discover,
      airplay: new NativeLinuxAirPlayProvider(sound, report, compositor),
      cast: new NativeLinuxChromecastProvider(report, compositor),
      applyReceiver: (state: ReceiverState) => {
        stopReceiver();
        if (!state.airplayEnabled) return undefined;
        const bin = state.backends.includes('uxplay')
          ? 'uxplay'
          : state.backends.includes('airshow')
            ? 'airshow'
            : undefined;
        if (!bin) return undefined;
        const args =
          bin === 'uxplay'
            ? [
                '-n',
                'YuzuOS',
                ...(state.requirePassword && state.password ? ['-pw', state.password] : []),
              ]
            : [];
        try {
          receiverProc = spawn(bin, args, { stdio: 'ignore' });
          receiverProc.on('error', () => {
            receiverProc = undefined;
          });
          return bin;
        } catch {
          return undefined;
        }
      },
    },
    sound,
  );
}
