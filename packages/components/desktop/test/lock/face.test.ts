/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { WebFace } from '../../src/lock/face/scan.js';
import { it, expect, vi } from 'vitest';
import {
  Challenge,
  enrollment,
  unlockChallenge,
  type Sample,
} from '../../src/lock/face/challenge.js';
import { withCamera } from '../../src/lock/camera.js';

function frame(dx = 0, dy = 0): Sample {
  const points = new Float32Array(1434);
  const point = (i: number, x: number, y: number, z = 0) => points.set([x, y, z], i * 3);
  point(234, 48, 120);
  point(454, 208, 120);
  point(33, 80, 100);
  point(133, 105, 100);
  point(362, 151, 100);
  point(263, 176, 100);
  point(61, 105, 156);
  point(291, 151, 156);
  point(159, 92, 96);
  point(145, 92, 104);
  point(386, 163, 96);
  point(374, 163, 104);
  point(468, 92, 100);
  point(473, 163, 100);
  point(1, 128 + dx, 128 + dy, -26);
  const embedding = new Float32Array(128);
  embedding[0] = 1;
  return { points, embedding, live: 0.98 };
}
const references = [Array.from(frame().embedding)];
it('unlocks by looking at the screen without a requested head movement', () => {
  const check = unlockChallenge(references, true);
  expect(check.passive).toBe(true);
  expect(new Set(check.steps)).toEqual(new Set(['Center']));
  expect(check.accept(frame())).toBe('next');
  expect(check.accept(frame())).toBe('pose');
  expect(check.accept(frame(0.2))).toBe('next');
  expect(check.accept(frame(0.1))).toBe('done');
});
it('keeps directional cues in enrollment and explicit strict mode', () => {
  const setup = new Challenge(enrollment, []);
  const poses = [frame(), frame(18), frame(0, -10), frame(-18), frame(0, 10), frame()];
  expect(poses.map((p) => setup.accept(p))).toEqual([
    'next',
    'next',
    'next',
    'next',
    'next',
    'done',
  ]);
  const strict = unlockChallenge(references, true, 'strict');
  expect(strict.accept(frame())).toBe('next');
  expect(strict.accept(frame(0.2))).toBe('pose');
  expect(['Left', 'Right']).toContain(strict.cue);
});
it('does not accept a closed eye, mismatched identities or sustained negative PAD evidence', () => {
  const check = unlockChallenge(references, true);
  const closed = frame();
  closed.points[159 * 3 + 1] = 104;
  expect(check.accept(closed)).toBe('eyes');
  const wrong = frame();
  wrong.embedding.reverse();
  expect([1, 2, 3].map(() => check.accept(wrong))).toEqual(['pose', 'pose', 'mismatch']);
  const fake = { ...frame(), live: 0.01 };
  expect([1, 2, 3].map(() => check.accept(fake))).toEqual(['lighting', 'lighting', 'spoof']);
});
it.each([null, 10000])(
  'waits for permission and keeps an active scan alive with absence limit %s',
  async (limit) => {
    vi.useFakeTimers();
    try {
      const controller = new AbortController();
      const stop = vi.fn();
      const stream = Object.assign({} as MediaStream, { getTracks: () => [{ stop }] });
      let seen: (() => void) | undefined;
      const task = withCamera(
        controller.signal,
        async (_stream, _signal, refresh) => {
          seen = refresh;
          return new Promise<void>(() => {});
        },
        undefined,
        limit,
        {
          getUserMedia: async () => {
            await new Promise((r) => setTimeout(r, 60000));
            return stream;
          },
        },
      ).catch((e: DOMException) => e.name);
      await vi.advanceTimersByTimeAsync(60000);
      expect(seen).toBeTypeOf('function');
      for (let i = 0; i < 10; i++) {
        await vi.advanceTimersByTimeAsync(8000);
        seen?.();
      }
      expect(stop).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(10000);
      expect(stop).toHaveBeenCalledTimes(limit === null ? 0 : 1);
      controller.abort();
      expect(await task).toBe('AbortError');
      expect(stop).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  },
);

it('requires neither a lens gaze nor movement commands when attention is off', () => {
  const check = unlockChallenge(references, false);
  for (const dx of [0, 0.2, 0.3]) {
    const s = frame(dx);
    s.points[468 * 3] = 82;
    expect(check.accept(s)).toBe(dx === 0.3 ? 'done' : 'next');
  }
});
it('starts only for enabled profiles with an enrolled face and honors manual override', async () => {
  const worker = vi.fn<() => Worker>();
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  });
  try {
    const face = new WebFace(worker);
    expect(face.automatic).toBe(false);
    face.configure({ enabled: true });
    expect(face.automatic).toBe(false);
    face.configure({ enrolled: 1 });
    expect(face.automatic).toBe(true);
    expect(face.settings.state().attention).toBe(false);
    face.configure({ automatic: false, attention: true });
    const reloaded = new WebFace(worker);
    expect(reloaded.automatic).toBe(false);
    expect(reloaded.settings.state().attention).toBe(true);
    reloaded.configure({ enabled: false, automatic: true });
    expect(reloaded.automatic).toBe(false);
    expect((await reloaded.scan(new AbortController().signal, vi.fn())).ok).toBe(false);
    expect(worker).not.toHaveBeenCalled();
    storage.set(
      'os.lockscreen.face.preferences.v1',
      JSON.stringify({ enabled: true, enrolled: 1, automatic: false, attention: true }),
    );
    const migrated = new WebFace(worker);
    expect(migrated.automatic).toBe(true);
    expect(migrated.settings.state().attention).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('falls back to default user-facing camera when a saved deviceId is stale', async () => {
  const stop = vi.fn();
  const stream = Object.assign({} as MediaStream, { getTracks: () => [{ stop }] });
  const getUserMedia = vi
    .fn()
    .mockRejectedValueOnce(new DOMException('Missing camera', 'OverconstrainedError'))
    .mockResolvedValueOnce(stream);
  const got = await withCamera(
    new AbortController().signal,
    async (s) => s,
    'stale-camera-id',
    null,
    { getUserMedia },
  );
  expect(got).toBe(stream);
  expect(getUserMedia).toHaveBeenNthCalledWith(1, {
    video: { deviceId: { exact: 'stale-camera-id' } },
    audio: false,
  });
  expect(getUserMedia).toHaveBeenNthCalledWith(2, {
    video: { facingMode: 'user' },
    audio: false,
  });
  expect(stop).toHaveBeenCalledTimes(1);
});
