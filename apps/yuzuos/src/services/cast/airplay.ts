/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Readable } from 'node:stream';
import {
  resolveAirPlayLatencyMs,
  type AirPlayEndpoint,
  type AirPlayProvider,
  type CastStream,
  type Connection,
  type ConnectResult,
  type SoundPort,
  type StreamEvents,
  type TransportControl,
} from '@kgx/desktop';
import type { Compositor } from '@kgx/spaces';
import { run as runTool, type Run } from './avahi.js';
import {
  capture,
  isNativeDrm,
  nativeScreenOutput,
  nativeStream,
  Resources,
  type Report,
} from './capture.js';
import { ownShares, type OwnShares } from './screen.js';
import {
  applyPipeWireSinkLatency,
  chooseSink,
  raopSink,
  SharedSpeaker,
  speaksRaop,
} from './speaker.js';

const PATIENCE = 90_000;
/** What `doubletake` says on its way. */
const SAYS = {
  code: /Enter the (?:PIN|code|receiver's (?:configured|pairing) password)/i,
  wrong: /pairing failed:/i,
  /** The receiver knows its own person only, whatever code is given. */
  refused: /pair-pin-start: HTTP 403/i,
  pair: /requires persistent media pairing/i,
  ready: /mirror session ready|streaming audio to |audio capture started|\[CAPTURE\] using /i,
  /** Sound for Apple's own devices goes by a clock on ports 319 and 320, which are guarded. */
  guarded: /bind PTP .* permission denied/i,
};
/** How long a receiver may still take the sound without the clock. Apple's never answer. */
const CLOCKLESS = 12_000;

const who = (e: AirPlayEndpoint): string[] => [
  '-target',
  e.ipAddress,
  '-cred-backend',
  'keyring',
  ...(e.mac ? ['-device-id', e.mac.match(/../g)?.join(':').toUpperCase() ?? e.mac] : []),
];
/** Sound alone cannot ask for a code: this asks for it, and the sound goes by what it has kept. */
export const pairArgs = (e: AirPlayEndpoint): string[] => [
  ...who(e),
  '-port',
  String(e.port),
  '-pair',
  '-test',
  '-no-audio',
];
export function doubletakeArgs(e: AirPlayEndpoint, s: Connection, source?: string): string[] {
  if (s.purpose === 'audio') return [...who(e), '-no-video'];
  const args = [
    ...who(e),
    '-port',
    String(e.port),
    '-video-codec',
    'h264',
    '-hwaccel',
    'auto',
    '-resolution',
    s.optimize === 'builtin' ? '1920x1080@60' : 'max',
  ];
  // Without a source it takes the screen live from the portal, a tenth of a second behind it.
  // What comes by a pipe is played like a film instead, seconds later.
  if (source) args.push('-video-source', source);
  return args;
}

interface Attempt {
  readonly args: readonly string[];
  readonly resources: Resources;
  readonly events: StreamEvents;
  readonly ended: () => void;
  readonly input?: Readable | undefined;
  /** The screen it may take from the portal. */
  readonly screen?: string | undefined;
  readonly pin?: string | undefined;
}
type Outcome = 'ready' | 'pair' | 'wrong' | 'refused' | 'guarded' | 'unavailable';

export class NativeLinuxAirPlayProvider implements AirPlayProvider {
  private readonly speaker: SharedSpeaker;
  constructor(
    private readonly sound: SoundPort,
    private readonly report: Report,
    private readonly compositor?: Compositor,
    private readonly run: Run = runTool,
    private readonly shares: OwnShares = ownShares,
  ) {
    this.speaker = new SharedSpeaker(run);
  }

  async connect(
    e: AirPlayEndpoint,
    s: Connection,
    events: StreamEvents,
    signal: AbortSignal,
    pin?: string,
  ): Promise<ConnectResult> {
    const { resources, disconnected } = nativeStream(signal, events, this.report);
    const failed = (result: Exclude<Outcome, 'ready' | 'pair'>): ConnectResult => {
      resources.close();
      return result;
    };
    try {
      if (s.purpose === 'audio' && speaksRaop(e)) {
        const { outputs, volume } = this.sound.state();
        const sink = raopSink(outputs, e);
        if (sink) {
          const latencyMs = sink.latencyMs ?? resolveAirPlayLatencyMs(e, { transport: 'raop' }).ms;
          await applyPipeWireSinkLatency(this.run, sink.id, latencyMs);
          resources.add(await chooseSink(this.run, sink.id, volume));
          events.status({ volume: Math.min(60, volume) / 100 });
          return this.stream(resources, events, sink.id);
        }
      }
      if (s.purpose === 'audio') {
        const latencyMs = resolveAirPlayLatencyMs(e, { transport: 'doubletake' }).ms;
        const release = await this.speaker.take(this.sound.state().volume, latencyMs);
        resources.add(release);
      }
      const attempt = { resources, events, ended: disconnected, pin };
      // A try that needs a code ends its film, which is no lost connection.
      const start = async (): Promise<Outcome> => {
        if (s.purpose === 'audio' || s.media)
          return this.play({ ...attempt, args: doubletakeArgs(e, s, s.media?.url) });
        const film = new Resources(this.report);
        resources.add(film.close);
        const over = (): void => {
          if (!film.closed) disconnected();
        };
        const live = isNativeDrm(this.compositor)
          ? { screen: (await nativeScreenOutput(s, this.compositor, film)).name }
          : { input: await capture(s, film, over, this.compositor) };
        if (signal.aborted) return 'unavailable';
        const args = doubletakeArgs(e, s, 'input' in live ? '-' : undefined);
        const outcome = await this.play({ ...attempt, args, ...live });
        if (outcome !== 'ready') film.close();
        return outcome;
      };
      const first = await start();
      if (first === 'ready') return this.stream(resources, events, '@DEFAULT_SINK@', s);
      if (first !== 'pair') return failed(first);
      const paired = await this.play({ ...attempt, args: pairArgs(e), once: true });
      if (paired !== 'ready') return failed(paired === 'pair' ? 'unavailable' : paired);
      const again = await start();
      if (again === 'ready') return this.stream(resources, events, '@DEFAULT_SINK@', s);
      return failed(again === 'pair' ? 'unavailable' : again);
    } catch (error) {
      this.report(`AirPlay: ${String(error)}`);
      return failed('unavailable');
    }
  }

  private stream(
    resources: Resources,
    events: StreamEvents,
    sink: string,
    s?: Connection,
  ): CastStream {
    return {
      stop: resources.close,
      control: async (command: TransportControl) => {
        if (command.action !== 'volume' || (s && s.purpose !== 'audio'))
          throw new Error('unsupported direct stream command');
        await this.run('pactl', 'set-sink-volume', sink, `${Math.round(command.value * 100)}%`);
        events.status({ volume: command.value });
      },
    };
  }

  /** Runs the sender until it plays, or, with `once`, until it has what it needs to play later. */
  private play({
    args,
    resources,
    events,
    ended,
    input,
    screen,
    pin,
    once = false,
  }: Attempt & { readonly once?: boolean }): Promise<Outcome> {
    return new Promise((resolve) => {
      let over: Outcome | undefined;
      let asked = false;
      let guarded = false;
      let tail = '';
      const finish = (outcome: Outcome): void => {
        if (over) return;
        over = outcome;
        clearTimeout(timer);
        if (outcome !== 'ready' || once) child.kill('SIGTERM');
        resolve(outcome);
      };
      let timer = setTimeout(() => finish('unavailable'), PATIENCE);
      const child = resources.process('doubletake', [...args], () => {
        if (child.pid !== undefined) this.shares.delete(child.pid);
        if (over) {
          if (over === 'ready' && !once) ended();
        } else if (SAYS.pair.test(tail)) finish('pair');
        else finish(asked && SAYS.wrong.test(tail) ? 'wrong' : 'unavailable');
      });
      if (screen !== undefined && child.pid !== undefined) this.shares.set(child.pid, screen);
      input?.pipe(child.stdin);
      const read = (data: Buffer): void => {
        if (over) return;
        tail = (tail + data.toString()).slice(-2048);
        if (SAYS.refused.test(tail)) return finish('refused');
        if (SAYS.ready.test(tail)) return finish('ready');
        if (!guarded && SAYS.guarded.test(tail)) {
          guarded = true;
          clearTimeout(timer);
          timer = setTimeout(() => finish('guarded'), CLOCKLESS);
        }
        if (asked || !SAYS.code.test(tail)) return;
        // The film goes where a code would, so the code comes first and by itself.
        if (input) return finish('pair');
        asked = true;
        void (pin ? Promise.resolve(pin) : events.requestPin()).then((code) => {
          if (over) return;
          if (code) child.stdin.write(`${code}\n`);
          else finish('unavailable');
        });
      };
      child.stderr.on('data', read);
      child.stdout.on('data', read);
    });
  }
}
