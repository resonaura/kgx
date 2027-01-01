/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';
import type { MediaBridge } from '@kgx/desktop/programs';

const run = promisify(execFile);
const flags = [
  '-v',
  'error',
  '-protocol_whitelist',
  'file',
  '-format_whitelist',
  'mp3,wav,flac,aac,mov,mp4,m4a,3gp,3g2,mj2,ogg,aiff,matroska,webm,asf',
];

/** Local streams go directly from FFmpeg to the session sound server. */
export const openAudio: NonNullable<MediaBridge['openAudio']> = async (path, signal) => {
  if (!isAbsolute(path) || !(await stat(path)).isFile()) throw new Error('Invalid audio file');
  const { stdout } = await run(
    'ffprobe',
    [
      ...flags,
      '-select_streams',
      'a:0',
      '-show_entries',
      'stream=codec_type:format=duration',
      '-of',
      'json',
      path,
    ],
    { signal, timeout: 10000, maxBuffer: 16384 },
  );
  const info = JSON.parse(stdout) as {
    streams?: { codec_type?: string }[];
    format?: { duration?: string };
  };
  const duration = Number(info.format?.duration);
  if (info.streams?.[0]?.codec_type !== 'audio' || !Number.isFinite(duration) || duration <= 0)
    throw new Error('No playable audio track.');
  return {
    duration,
    async play(time, stop) {
      stop.throwIfAborted();
      if (!Number.isFinite(time) || time < 0 || time > duration)
        throw new Error('Invalid audio position');
      await run(
        'ffmpeg',
        [
          ...flags,
          '-nostdin',
          '-ss',
          String(time),
          '-i',
          path,
          '-map',
          '0:a:0',
          '-vn',
          '-ac',
          '2',
          '-f',
          'pulse',
          '-buffer_duration',
          '60',
          'YuzuOS Quick Look',
        ],
        { signal: stop, maxBuffer: 65536, killSignal: 'SIGKILL' },
      );
    },
  };
};
