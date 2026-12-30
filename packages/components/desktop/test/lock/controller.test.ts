/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { LockScreenController } from '../../src/lock/controller.js';
import { WebPlatformLockAdapter, FIRST_UNLOCK } from '../../src/lock/web.js';
import type { LockPlatform, Verdict } from '../../src/lock/ports.js';
import { idlePhase, LOCK, readLock } from '../../src/lock/preferences.js';
import { withCamera } from '../../src/lock/camera.js';

function deferred<T>() {
  let resolve: (value: T) => void = () => {
    throw new Error('Missing promise resolver');
  };
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { resolve, promise };
}
function store() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    data,
  };
}
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it('only consumes the first visit after approval, preserves manual lock and reveals the third hint', async () => {
  const storage = store();
  const adapter = new WebPlatformLockAdapter(storage);
  const lock = new LockScreenController(adapter);
  expect(lock.state().phase).toBe('LOCKED_IDLE');
  lock.input();
  for (let i = 1; i <= 3; i++) {
    lock.submit('wrong');
    await vi.advanceTimersByTimeAsync(0);
    expect(lock.state().phase).toBe('AUTH_ERROR');
    await vi.advanceTimersByTimeAsync(420);
    expect(lock.state().hint).toBe(i >= 3);
    expect(storage.getItem(FIRST_UNLOCK)).toBeNull();
  }
  lock.submit('yuzu');
  await vi.advanceTimersByTimeAsync(400);
  expect(storage.getItem(FIRST_UNLOCK)).toBe('true');
  const next = new LockScreenController(new WebPlatformLockAdapter(storage));
  expect(next.state().phase).toBe('UNLOCKED');
  next.lock();
  expect(next.state().phase).toBe('LOCKING');
  await vi.advanceTimersByTimeAsync(1);
  expect(next.state().phase).toBe('LOCKED_IDLE');
});
it('rotates the public demo password, stores no plaintext and requires the old secret', async () => {
  const storage = store();
  const adapter = new WebPlatformLockAdapter(storage);
  await expect(adapter.change('bad', 'sensitive-test-string', 'hint')).rejects.toThrow();
  await adapter.change('yuzu', 'sensitive-test-string', 'hint');
  expect([...storage.data.values()].join()).not.toContain('sensitive-test-string');
  const loaded = new WebPlatformLockAdapter(storage);
  const signal = new AbortController().signal;
  expect((await loaded.verify('yuzu', 'yuzu', signal)).ok).toBe(false);
  expect((await loaded.verify('yuzu', 'sensitive-test-string', signal)).ok).toBe(true);
  expect(loaded.profile.state().hint).toBe('hint');
});
it('cancels racing biometric and password attempts, ignores stale success after Esc', async () => {
  const base = new WebPlatformLockAdapter(store());
  const password = deferred<Verdict>();
  const face = deferred<Verdict>();
  const finger = deferred<Verdict>();
  const signals: AbortSignal[] = [];
  const unlock = vi.fn(async () => {});
  const platform: LockPlatform = {
    ...base,
    surface: { ...base.surface, unlock },
    auth: {
      verify: async (_user, _password, signal) => {
        signals.push(signal);
        return password.promise;
      },
    },
    biometrics: () => [
      {
        factor: 'face',
        automatic: true,
        scan: async (signal, show) => {
          signals.push(signal);
          show('Looking', true);
          return face.promise;
        },
      },
      {
        factor: 'fingerprint',
        automatic: true,
        scan: async (signal) => {
          signals.push(signal);
          return finger.promise;
        },
      },
    ],
  };
  const c = new LockScreenController(platform);
  const stop = c.start();
  expect(c.state().camera).toBe(true);
  c.input();
  c.submit('secret');
  finger.resolve({ ok: true });
  await vi.advanceTimersByTimeAsync(1);
  expect(c.state().camera).toBe(false);
  expect(signals.map((s) => s.aborted)).toEqual([true, false, true]);
  password.resolve({ ok: true });
  face.resolve({ ok: true });
  await vi.advanceTimersByTimeAsync(500);
  expect(unlock).toHaveBeenCalledTimes(1);
  stop();
  const d = new LockScreenController(platform);
  d.input();
  d.submit('secret');
  d.escape();
  await vi.advanceTimersByTimeAsync(500);
  expect(d.state().phase).toBe('LOCKED_IDLE');
  expect(unlock).toHaveBeenCalledTimes(1);
});
it('blocks retries for the adapter-specified cooldown', async () => {
  const base = new WebPlatformLockAdapter(store());
  const verify = vi.fn(async () => ({ ok: false as const, retryMs: 60000 }));
  const c = new LockScreenController({ ...base, auth: { verify }, biometrics: () => [] });
  c.input();
  c.submit('password');
  await vi.advanceTimersByTimeAsync(1000);
  c.escape();
  c.input();
  c.submit('password');
  expect(verify).toHaveBeenCalledTimes(1);
  expect(c.state().phase).toBe('AUTH_LOCKOUT');
  await vi.advanceTimersByTimeAsync(59000);
  expect(c.state().phase).toBe('LOCKED_INPUT');
});
it('uses the earliest saver or display deadline, with distinct on-battery and mains settings', () => {
  const p = readLock({
    saver: 120,
    battery: 60,
    mains: 300,
    grace: 5,
    weight: -10,
    material: 'unknown',
  });
  expect(p.weight).toBe(LOCK.weight);
  expect(idlePhase(p, false, 64000)).toEqual({ saver: true, blank: true, locked: false });
  expect(idlePhase(p, false, 65000).locked).toBe(true);
  expect(idlePhase(p, true, 70000).saver).toBe(false);
  expect(idlePhase(p, true, 125000)).toEqual({ saver: true, blank: false, locked: true });
  expect(idlePhase({ ...p, grace: -1 }, true, 1e9).locked).toBe(false);
});
it.each(['abort', 'late permission', 'timeout', 'success'])(
  'releases all camera tracks on %s',
  async (reason) => {
    const abort = new AbortController();
    const stop = vi.fn();
    const source = Object.assign({} as MediaStream, { getTracks: () => [{ stop }, { stop }] });
    const grant = deferred<MediaStream>();
    const result = withCamera(
      abort.signal,
      async () => (reason === 'success' ? true : new Promise<boolean>(() => {})),
      undefined,
      9000,
      { getUserMedia: () => grant.promise },
    );
    const seen = result.catch(() => false);
    if (reason !== 'late permission') grant.resolve(source);
    await vi.advanceTimersByTimeAsync(1);
    if (reason === 'abort' || reason === 'late permission') abort.abort();
    if (reason === 'late permission') grant.resolve(source);
    await vi.advanceTimersByTimeAsync(9000);
    expect(await seen).toBe(reason === 'success');
    expect(stop).toHaveBeenCalledTimes(2);
  },
);

it('keeps demo accounts separate, requires a password to switch and never unlocks another user', async () => {
  const memory = store(),
    p = new WebPlatformLockAdapter(memory);
  await expect(p.addUser('guest', 'Guest', 'guestpass', 'wrong')).rejects.toThrow();
  await p.addUser('guest', 'Guest', 'guestpass', 'yuzu');
  const signal = new AbortController().signal;
  expect(await p.verify('guest', 'guestpass', signal)).toEqual({ ok: false });
  await expect(p.switchUser('guest', 'wrong')).rejects.toThrow();
  await p.switchUser('guest', 'guestpass');
  expect(p.profile.state().name).toBe('Guest');
  expect((await p.verify('yuzu', 'yuzu', signal)).ok).toBe(false);
  await expect(p.manage('guestpass', { automatic: true })).rejects.toThrow();
  expect(p.isAdmin('guest')).toBe(false);
  const restored = new WebPlatformLockAdapter(memory);
  expect(restored.firstVisit).toBe(true);
  expect(restored.profile.state().id).toBe('guest');
  await restored.switchUser('yuzu', 'yuzu');
  await restored.manage('yuzu', { id: 'guest', name: 'Visitor', admin: true, password: 'other' });
  expect(restored.isAdmin('guest')).toBe(true);
  expect(restored.accounts.state()[1]?.name).toBe('Visitor');
  await expect(restored.switchUser('guest', 'guestpass')).rejects.toThrow();
  await restored.manage('yuzu', { remove: 'guest' });
  await restored.manage('yuzu', { automatic: false });
  expect(restored.accounts.state().map((u) => u.id)).toEqual(['yuzu']);
  await restored.surface.unlock();
  expect(new WebPlatformLockAdapter(memory).firstVisit).toBe(true);
});
