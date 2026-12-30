/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { offerAudioContext } from '../../src/services/audio/web.js';
import { clockWaits } from '../../src/services/kept/clock.js';

describe('the sound of programs', () => {
  it('is read only when one asks for it, and once', () => {
    class Context {}
    const load = vi.fn(() => ({ AudioContext: Context }));
    const place = {};
    offerAudioContext(vi.fn(), load, place);
    expect(load).not.toHaveBeenCalled();
    expect(Reflect.get(place, 'AudioContext')).toBe(Context);
    expect(Reflect.get(place, 'AudioContext')).toBe(Context);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('is missing with a reason where it does not load, and never replaces another', () => {
    const report = vi.fn();
    const place = {};
    const load = (): never => {
      throw new Error('no library');
    };
    offerAudioContext(report, load, place);
    expect(Reflect.get(place, 'AudioContext')).toBeUndefined();
    expect(Reflect.get(place, 'AudioContext')).toBeUndefined();
    expect(report.mock.calls).toEqual([['There is no sound: Error: no library']]);
    const own = { AudioContext: 1 };
    offerAudioContext(report, load, own);
    expect(own.AudioContext).toBe(1);
  });
});

describe('the clock after a start of the computer', () => {
  it('runs without a window only where something is to ring', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'clock-'));
    try {
      const file = join(folder, 'clock.json');
      expect(await clockWaits(file)).toBe(false);
      await writeFile(file, JSON.stringify({ alarms: [{ enabled: false }], timers: [] }));
      expect(await clockWaits(file)).toBe(false);
      await writeFile(file, JSON.stringify({ alarms: [{ enabled: true }], timers: [] }));
      expect(await clockWaits(file)).toBe(true);
      await writeFile(file, JSON.stringify({ alarms: [], timers: [{ running: true }] }));
      expect(await clockWaits(file)).toBe(true);
      await writeFile(file, '{');
      await expect(clockWaits(file)).rejects.toThrow();
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
