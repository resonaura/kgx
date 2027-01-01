/* SPDX-License-Identifier: Apache-2.0 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createSocket } from 'node:dgram';
import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { CAST_HLS_LATENCY_MS, type Connection, type StreamEvents } from '@kgx/desktop';
import type { Compositor, CompositorCapture, CompositorOutput } from '@kgx/spaces';
import { readOutputs } from '../displays/sway.js';
import { run, type Run } from './avahi.js';
import { createCompensatedNullSink } from './speaker.js';

/** Ends a program together with the one that started it. */
const BOUND = '/usr/bin/setpriv';

export class Resources {
  private stops: (() => void | Promise<unknown>)[] = [];
  closed = false;
  constructor(private report: (message: string) => void) {}
  add(fn: () => void | Promise<unknown>) {
    if (this.closed) {
      this.cleanup(fn);
      throw new Error('cancelled');
    }
    this.stops.push(fn);
  }
  private cleanup(fn: () => void | Promise<unknown>) {
    Promise.resolve()
      .then(fn)
      .catch(() => this.report('Could not release a casting resource'));
  }
  close = () => {
    this.closed = true;
    for (const fn of this.stops.splice(0).reverse()) this.cleanup(fn);
  };
  process(cmd: string, args: string[], ended: () => void) {
    // What sends the screen or the sound must not go on when the shell is gone.
    const child = existsSync(BOUND)
      ? spawn(BOUND, ['--pdeathsig', 'TERM', cmd, ...args], { stdio: 'pipe' })
      : spawn(cmd, args, { stdio: 'pipe' });
    child.on('error', ended);
    child.once('exit', ended);
    child.stdin.on('error', ended);
    child.stderr.resume();
    this.add(() => {
      if (child.exitCode === null) child.kill('SIGTERM');
    });
    return child;
  }
}

import { encoderFor } from './encoder.js';

export type Report = (message: string) => void;
export function nativeStream(signal: AbortSignal, events: StreamEvents, report: Report) {
  const resources = new Resources(report);
  const disconnected = () => {
    if (resources.closed) return;
    resources.close();
    events.disconnected();
  };
  signal.addEventListener('abort', resources.close, { once: true });
  resources.add(() => signal.removeEventListener('abort', resources.close));
  return { resources, disconnected };
}

export async function waitFor<T>(
  compositor: Compositor,
  predicate: () => T | undefined,
  timeoutMs = 3000,
): Promise<T> {
  const immediate = predicate();
  if (immediate !== undefined) return immediate;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      unsub();
      reject(new Error('timed out waiting for compositor resource'));
    }, timeoutMs);
    const unsub = compositor.subscribe(() => {
      const found = predicate();
      if (found !== undefined) {
        clearTimeout(timer);
        unsub();
        resolve(found);
      }
    });
  });
}

export function isNativeDrm(compositor: Compositor | undefined): compositor is Compositor {
  return (
    compositor !== undefined &&
    compositor.state().backend === 'drm' &&
    compositor.startCapture !== undefined &&
    compositor.stopCapture !== undefined
  );
}

/** Selects or creates a native DRM compositor output (physical or `VIRTUAL-*`) without Sway. */
export async function nativeScreenOutput(
  s: Connection,
  compositor: Compositor,
  resources: Resources,
): Promise<CompositorOutput> {
  const active = () => (compositor.state().outputs ?? []).filter((o) => o.dpms);
  if (s.mode !== 'extend') {
    const list = active();
    const primary = list.find((o) => o.x === 0 && o.y === 0) ?? list[0];
    if (!primary) throw new Error('no display');
    return primary;
  }
  if (!compositor.createVirtualOutput || !compositor.removeVirtualOutput) {
    throw new Error('compositor does not support virtual outputs');
  }
  const name = 'CAST-' + randomUUID().replaceAll('-', '').slice(0, 8);
  compositor.createVirtualOutput({ id: name, width: 1920, height: 1080, refreshMhz: 60_000 });
  resources.add(() => compositor.removeVirtualOutput?.(name));
  return waitFor(compositor, () => active().find((o) => o.name === name));
}

export async function screenOutput(s: Connection, resources: Resources, call: Run = run) {
  const outputs = async () => readOutputs(JSON.parse(await call('swaymsg', '-rt', 'get_outputs')));
  const before = await outputs();
  if (s.mode !== 'extend') {
    const primary = before.find((o) => o.x === 0 && o.y === 0) ?? before[0];
    if (!primary) throw new Error('no display');
    return primary.name;
  }
  await call('swaymsg', '-r', 'create_output');
  const created = (await outputs()).filter(
    (o) => !before.some((old) => old.name === o.name) && /^(HEADLESS|WL|X11)-\d+$/.test(o.name),
  );
  if (created.length !== 1) throw new Error('cannot identify virtual display');
  const name = created[0].name;
  resources.add(() => call('swaymsg', '-r', 'output', name, 'unplug'));
  await call('swaymsg', '-r', 'output', name, 'mode', '--custom', '1920x1080@60Hz');
  return name;
}
async function localAddress(ip: string) {
  const socket = createSocket(isIP(ip) === 6 ? 'udp6' : 'udp4');
  try {
    return await new Promise<string>((resolve, reject) => {
      socket.once('error', reject);
      socket.connect(8009, ip, () => resolve(socket.address().address));
    });
  } finally {
    socket.close();
  }
}
export async function capture(
  s: Connection,
  resource: Resources,
  ended: () => void,
  compositor?: Compositor,
) {
  const monitor = await run('pactl', 'get-default-sink');
  if (isNativeDrm(compositor)) {
    const output = await nativeScreenOutput(s, compositor, resource);
    const id = 'cast-' + randomUUID().replaceAll('-', '').slice(0, 12);
    compositor.startCapture?.({ id, output: output.name, fps: 30, pointer: true });
    resource.add(() => compositor.stopCapture?.(id));
    const stream: CompositorCapture = await waitFor(compositor, () =>
      compositor.state().captures?.find((c) => c.id === id),
    );
    const { before, picture } = await encoderFor(stream.width, stream.height);
    const p = resource.process(
      'ffmpeg',
      [
        '-nostdin',
        ...before,
        // A screen where nothing moves sends less than all of its pictures.
        '-use_wallclock_as_timestamps',
        '1',
        '-f',
        'rawvideo',
        '-pixel_format',
        stream.pixelFormat,
        '-video_size',
        `${stream.width}x${stream.height}`,
        '-framerate',
        String(stream.fps),
        '-i',
        `unix://${stream.socket}`,
        '-f',
        'pulse',
        '-i',
        monitor + '.monitor',
        ...picture,
        '-g',
        '30',
        '-c:a',
        'aac',
        '-f',
        'matroska',
        'pipe:1',
      ],
      ended,
    );
    return p.stdout;
  }

  const output = await screenOutput(s, resource);
  const p = resource.process(
    'wf-recorder',
    [
      '-o',
      output,
      '--audio=' + monitor + '.monitor',
      '-D',
      '-r',
      '30',
      '-x',
      'yuv420p',
      '-c',
      'libx264',
      '-p',
      'tune=zerolatency',
      '-p',
      'g=30',
      '-C',
      'aac',
      '-m',
      'matroska',
      '-f',
      'pipe:1',
    ],
    ended,
  );
  return p.stdout;
}

/** The small rolling playlist only accepts the selected receiver and exact segment names. */
export async function castPlaylist(
  ip: string,
  s: Connection,
  resources: Resources,
  ended: () => void,
  compositor?: Compositor,
) {
  const address = await localAddress(ip);
  const dir = await mkdtemp(join(tmpdir(), 'yuzu-stream-'));
  resources.add(() => rm(dir, { recursive: true, force: true }));
  const secret = '/' + randomUUID() + '/';
  const server = createServer(async (req, res) => {
    const name = req.url?.slice(secret.length);
    if (
      req.socket.remoteAddress !== ip ||
      !req.url?.startsWith(secret) ||
      !name ||
      !/^live(?:\.m3u8|\d+\.ts)$/.test(name) ||
      !['HEAD', 'GET'].includes(req.method ?? '')
    ) {
      res.writeHead(404).end();
      return;
    }
    try {
      const bytes = await readFile(join(dir, name));
      res.writeHead(200, {
        'content-type': name.endsWith('ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl',
        'access-control-allow-origin': '*',
        'cache-control': 'no-store',
        'content-length': bytes.length,
      });
      res.end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, address, resolve);
  });
  resources.add(() => {
    server.close();
    server.closeAllConnections();
  });
  const listen = server.address();
  if (!listen || typeof listen === 'string') throw new Error('no listener');
  const audio = s.purpose === 'audio';
  const sink = 'yuzu_' + randomUUID().replaceAll('-', '');
  if (audio) {
    const old = await run('pactl', 'get-default-sink');
    const virtualSink = await createCompensatedNullSink(
      run,
      sink,
      'GoogleCast',
      CAST_HLS_LATENCY_MS,
    );
    resources.add(async () => {
      try {
        if ((await run('pactl', 'get-default-sink')) === sink)
          await run('pactl', 'set-default-sink', old);
      } finally {
        await virtualSink.unload();
      }
    });
    await run('pactl', 'set-default-sink', sink);
  }
  const input = audio ? undefined : await capture(s, resources, ended, compositor);
  const args = audio
    ? ['-f', 'pulse', '-i', sink + '.monitor', '-c:a', 'aac']
    : ['-i', 'pipe:0', '-c', 'copy'];
  const file = join(dir, 'live.m3u8');
  const encoder = resources.process(
    'ffmpeg',
    [
      '-nostdin',
      ...args,
      '-f',
      'hls',
      '-hls_time',
      '1',
      '-hls_list_size',
      '4',
      '-hls_flags',
      'delete_segments+temp_file',
      file,
    ],
    ended,
  );
  encoder.stdout.resume();
  input?.pipe(encoder.stdin);
  for (let i = 0; i < 100 && !resources.closed; i++) {
    if (
      await stat(file).then(
        (st) => st.size > 0,
        () => false,
      )
    )
      return (
        'http://' +
        (isIP(address) === 6 ? '[' + address + ']' : address) +
        ':' +
        listen.port +
        secret +
        'live.m3u8'
      );
    await delay(100);
  }
  throw new Error('no playlist');
}
