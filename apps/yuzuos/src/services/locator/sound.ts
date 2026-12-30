/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const SINK = '@DEFAULT_AUDIO_SINK@';
const CHIME = '/usr/share/sounds/freedesktop/stereo/alarm-clock-elapsed.oga';
/** Loud enough to be found by, whatever the volume was. */
const LOUD = 0.8;

/** What `wpctl get-volume` prints, as `Volume: 0.42 [MUTED]`. */
export function readVolume(printed: string): { readonly level: number; readonly muted: boolean } {
  const level = Number(/([\d.]+)/.exec(printed)?.[1] ?? '1');
  return { level: Number.isFinite(level) ? level : 1, muted: printed.includes('[MUTED]') };
}

/** Sounds from this computer until it is stopped; the volume is then as it was. */
export function createCaller(report: (error: unknown) => void) {
  let player: ChildProcess | undefined;
  const play = async (): Promise<void> => {
    if (player) return;
    const { stdout } = await run('wpctl', ['get-volume', SINK], { timeout: 2000 });
    const before = readVolume(stdout);
    const back = async (): Promise<void> => {
      await run('wpctl', ['set-volume', SINK, String(before.level)], { timeout: 2000 });
      if (before.muted) await run('wpctl', ['set-mute', SINK, '1'], { timeout: 2000 });
    };
    await run('wpctl', ['set-mute', SINK, '0'], { timeout: 2000 });
    await run('wpctl', ['set-volume', SINK, String(Math.max(LOUD, before.level))], {
      timeout: 2000,
    });
    player = spawn('pw-play', [CHIME], { stdio: 'ignore' });
    const over = (): void => {
      if (!player) return;
      player = undefined;
      back().catch(report);
    };
    player.once('error', (error) => {
      report(error);
      over();
    });
    player.once('exit', over);
  };
  return { play, stop: (): void => void player?.kill() };
}
