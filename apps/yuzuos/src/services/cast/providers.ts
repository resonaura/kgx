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
import { NativeLinuxAirPlayProvider } from './airplay.js';
import { discover } from './avahi.js';
export { offerAudio } from './shared.js';
import { castPlaylist, isNativeDrm, nativeStream, type Report } from './capture.js';
import { CastV2Client } from './chromecast.js';

function contentTypeFor(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes('.m3u8')) return 'application/x-mpegURL';
  if (lower.includes('.mp3')) return 'audio/mpeg';
  if (lower.includes('.m4a') || lower.includes('.aac')) return 'audio/mp4';
  if (lower.includes('.wav')) return 'audio/wav';
  if (lower.includes('.ogg')) return 'audio/ogg';
  if (lower.includes('.webm')) return 'video/webm';
  return 'video/mp4';
}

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
    try {
      const url =
        s.media?.url ??
        (await castPlaylist(e.ipAddress, s, resources, disconnected, this.compositor));
      if (resources.closed) return 'unavailable';
      const client = new CastV2Client(
        e.ipAddress,
        e.port || 8009,
        (status) => {
          if (status.idle) {
            disconnected();
            return;
          }
          events.status({
            ...(status.playing !== undefined ? { playing: status.playing } : {}),
            ...(status.position !== undefined ? { position: status.position } : {}),
            ...(status.volume !== undefined ? { volume: status.volume } : {}),
          });
        },
        disconnected,
      );
      await client.connect(signal);
      resources.add(() => client.stopPlayback());
      await client.load(url, contentTypeFor(url), s.media?.title ?? 'YuzuOS');
      return {
        stop: resources.close,
        async control(c) {
          if (c.action === 'seek' && typeof c.value === 'number') await client.seek(c.value);
          else if (c.action === 'volume' && typeof c.value === 'number')
            await client.setVolume(c.value);
          else if (c.action === 'pause') await client.pause();
          else if (c.action === 'play') await client.play();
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
  const nativeDrm = isNativeDrm(compositor);
  return new CastSessions(
    {
      watch: (emit) => discover(emit, undefined, { nativeDrm }),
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
