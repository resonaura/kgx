/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { moviePoster, openMovie } from '../../src/services/photos/video.js';
import { commandOf } from '../../src/services/voice/run.js';

const ffmpeg = await commandOf('ffmpeg', process.env);
const probe = await commandOf('ffprobe', process.env);

it.skipIf(!ffmpeg || !probe)(
  'paces native frames and decodes one image for a paused seek',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'film-test-'));
    try {
      const file = join(dir, 'demo.mp4');
      await promisify(execFile)('ffmpeg', [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=s=160x90:r=30:d=0.8',
        '-threads',
        '1',
        '-c:v',
        'mpeg4',
        file,
      ]);
      expect(await moviePoster(file, 96)).toMatch(/^data:image\/jpeg;base64,\/9j\//);
      const signal = new AbortController().signal;
      const movie = await openMovie(file, signal);
      try {
        expect([movie.width, movie.height]).toEqual([160, 90]);
        const times: number[] = [];
        const frames = new Set<string>();
        await movie.render({
          signal,
          time: 0,
          playing: true,
          rate: 1,
          volume: 0,
          frame: (rgba) => {
            times.push(performance.now());
            frames.add(Buffer.from(rgba).toString('base64'));
          },
        });
        expect(frames.size).toBeGreaterThan(5);
        expect((times.at(-1) ?? 0) - (times[0] ?? 0)).toBeGreaterThan(550);
      } finally {
        await movie.close();
      }
      const memory = await openMovie(await readFile(file), signal);
      try {
        const paused: number[] = [];
        await memory.render({
          signal,
          time: 0.33,
          playing: false,
          rate: 1,
          volume: 0,
          frame: (_rgba, at) => paused.push(at),
        });
        expect(paused).toEqual([0.33]);
      } finally {
        await memory.close();
      }
      await expect(openMovie(new Uint8Array(16), signal)).rejects.toThrow();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
);
