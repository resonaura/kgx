/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScreenPicture } from '@kgx/desktop';
import { camerasIn, deviceSource } from '../../src/services/optics/cameras.js';
import { openFeed } from '../../src/services/optics/feed.js';
import { Frames } from '../../src/services/optics/frames.js';
import { sharedCameras, sharedSource } from '../../src/services/optics/shared.js';
import type { Spawn } from '../../src/services/voice/run.js';

const frame = (width: number, height: number, value: number): Buffer =>
  Buffer.concat([
    Buffer.from(
      `P7\nWIDTH ${width}\nHEIGHT ${height}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`,
    ),
    Buffer.alloc(width * height * 4, value),
  ]);

/** A program that says what the test wants. */
function program() {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: vi.fn(() => true),
  });
  const start = vi.fn((): ReturnType<Spawn> => child as never);
  return { child, start };
}

const folders: string[] = [];
afterEach(async () => {
  await Promise.all(folders.splice(0).map((one) => rm(one, { recursive: true, force: true })));
});

describe('the cameras of Linux', () => {
  it('are the first devices of what the kernel lists', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'yuzu-cameras-'));
    folders.push(folder);
    const devices = [
      ['video10', 'USB Camera', '0'],
      ['video0', 'Integrated Camera: Integrated C', '0'],
      ['video1', 'Integrated Camera: Integrated C', '1'],
      ['video2', 'Studio Desk View Camera', '0'],
      ['v4l-subdev0', 'sensor', '0'],
    ] as const;
    for (const [id, name, index] of devices) {
      await mkdir(join(folder, id));
      await writeFile(join(folder, id, 'name'), `${name}\n`);
      await writeFile(join(folder, id, 'index'), `${index}\n`);
    }
    expect(await camerasIn(folder)).toEqual([
      { id: 'video0', kind: 'camera', name: 'Integrated Camera' },
      { id: 'video2', kind: 'desk' },
      { id: 'video10', kind: 'camera', name: 'USB Camera' },
    ]);
    expect(await camerasIn(join(folder, 'none'))).toEqual([]);
  });

  it('send pictures that are cut out of the stream wherever its parts end', () => {
    const seen: ScreenPicture[] = [];
    const frames = new Frames((one) => seen.push(one));
    const all = Buffer.concat([frame(3, 2, 7), frame(3, 2, 8), frame(5, 1, 9)]);
    for (let at = 0; at < all.length; at += 5) frames.push(all.subarray(at, at + 5));
    expect(seen.map(({ width, height, pixels }) => [width, height, pixels[0]])).toEqual([
      [3, 2, 7],
      [3, 2, 8],
      [5, 1, 9],
    ]);
    expect(() => new Frames(() => undefined).push(Buffer.alloc(300, 1))).toThrow('no pictures');
  });

  it('show the newest picture, and tell when they are gone', async () => {
    const { child, start } = program();
    const gone = vi.fn();
    const opened = openFeed(deviceSource('ffmpeg', 'video0'), { gone }, start);
    child.stdout.write(frame(4, 4, 10));
    const feed = await opened;
    expect(feed).toMatchObject({ width: 4, height: 4 });
    child.stdout.write(frame(4, 4, 200));
    const area = { x: 0, y: 0, width: 4, height: 4 };
    await vi.waitFor(() => expect(feed.look(area, 2, 2)?.pixels[0]).toBe(200));
    child.emit('close', 1);
    expect(gone).toHaveBeenCalledOnce();
  });

  it('say why they do not open', async () => {
    const { child, start } = program();
    const opened = openFeed(deviceSource('ffmpeg', 'video0'), { gone: vi.fn() }, start);
    child.stderr.write('/dev/video0: Device or resource busy\n');
    await new Promise((rest) => setImmediate(rest));
    child.emit('close', 1);
    await expect(opened).rejects.toThrow('Device or resource busy');
  });

  it('are shared by PipeWire, all but those that the system makes', () => {
    const node = (props: object, size: object, state = 'suspended') => ({
      info: { state, params: { EnumFormat: [{ size }] }, props },
    });
    const real = {
      'media.class': 'Video/Source',
      'node.name': 'v4l2_input.pci',
      'node.description': 'FaceTime HD (V4L2)',
      'object.serial': 115,
      'api.v4l2.path': '/dev/video0',
    };
    const ours = { ...real, 'node.name': 'yuzu_virtual_camera' };
    const dump = [
      node(real, { width: 1296, height: 736 }, 'running'),
      node(ours, { width: 1, height: 1 }),
      {},
    ];
    const [camera, ...more] = sharedCameras(JSON.stringify(dump));
    expect(more).toEqual([]);
    expect(camera).toEqual({
      serial: '115',
      device: '/dev/video0',
      name: 'FaceTime HD',
      width: 1296,
      height: 736,
      packed: false,
      runs: true,
    });
    if (!camera) throw new Error('there is no camera');
    expect(sharedSource('gst', camera, 'me', 20).args).toContain('target-object=115');
    expect(sharedSource('gst', { ...camera, packed: true }, 'me', 20).args).toContain('jpegdec');
  });

  it('negotiates the native FaceTime HD mode before adapting preview rate', () => {
    const mode = {
      format: 'YUY2',
      framerate: { num: 30, denom: 1 },
      size: { width: 1296, height: 736 },
    };
    const [camera] = sharedCameras(
      JSON.stringify([
        {
          info: {
            props: { 'media.class': 'Video/Source', 'object.serial': 7 },
            params: { EnumFormat: [mode] },
          },
        },
      ]),
    );
    if (!camera) throw new Error('camera missing');
    const { args } = sharedSource('gst', camera, 'me', 20);
    const input = args.indexOf('video/x-raw,format=YUY2,width=1296,height=736,framerate=30/1');
    expect(input).toBeGreaterThan(args.indexOf('pipewiresrc'));
    expect(input).toBeLessThan(args.indexOf('videorate'));
    expect(args).toContain('video/x-raw,format=RGBA,width=1296,height=736,framerate=20/1');
  });
});
