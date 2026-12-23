/* SPDX-License-Identifier: Apache-2.0. */
// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';

const renderer = vi.hoisted(() => ({
  init: vi.fn(),
  isInitialized: () => false,
  setWindowTitle: vi.fn(),
}));
vi.mock('@kgx/react', () => ({
  createRenderer: () => renderer,
  createRoot: () => ({ render: vi.fn() }),
}));
vi.mock('@kgx/renderer-native', () => ({ KGX_CONTENT_HOST: {} }));
vi.mock('@kgx/renderer-canvas/web', () => ({ KGX_WEB_CANVAS_HOST: {} }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
  renderer.setWindowTitle.mockReset();
  document.body.replaceChildren();
});

function clock(initiallyHidden = false) {
  let hidden = initiallyHidden;
  let now = 0;
  let next = 0;
  const scheduled = new Map<number, FrameRequestCallback>();
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() =>
    hidden ? 'hidden' : 'visible',
  );
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    scheduled.set(++next, callback);
    return next;
  });
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => scheduled.delete(handle));
  return {
    visible(value: boolean) {
      hidden = !value;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    advance(ms: number) {
      now += ms;
      if (hidden) return;
      const callbacks = [...scheduled.values()];
      scheduled.clear();
      for (const frame of callbacks) frame(now);
    },
    scheduled,
  };
}

it('resumes window and canvas startup after Chrome suspends background frames', async () => {
  const { startWasm } = await import('../src/wasm.js');
  const timer = clock();
  const frame = document.createElement('div');
  const canvas = document.createElement('canvas');
  renderer.setWindowTitle.mockImplementationOnce(() => {
    throw new Error('KazumiGX web window is not ready');
  });
  const result = startWasm(frame);
  const done = expect(result).resolves.toHaveProperty('render');
  await vi.dynamicImportSettled();
  expect(renderer.setWindowTitle).toHaveBeenCalledOnce();
  timer.visible(false);
  timer.advance(60_000);
  timer.visible(true);
  timer.advance(16);
  await Promise.resolve();
  expect(renderer.setWindowTitle).toHaveBeenCalledTimes(2);
  timer.visible(false);
  timer.advance(60_000);
  document.body.append(canvas);
  timer.visible(true);
  timer.advance(16);
  await done;
  expect(frame.querySelector('canvas')).toBe(canvas);
  expect(timer.scheduled.size).toBe(0);
});

it('counts only visible time toward the timeout and releases the visibility listener', async () => {
  const { startWasm } = await import('../src/wasm.js');
  const timer = clock(true);
  renderer.setWindowTitle.mockImplementation(() => {
    throw new Error('window is not ready');
  });
  const done = expect(startWasm(document.createElement('div'))).rejects.toThrow(
    'did not become ready',
  );
  await vi.dynamicImportSettled();
  timer.advance(90_000);
  timer.visible(true);
  timer.advance(6_000);
  await Promise.resolve();
  timer.visible(false);
  timer.advance(90_000);
  timer.visible(true);
  timer.advance(3_999);
  await Promise.resolve();
  expect(timer.scheduled.size).toBe(1);
  timer.advance(1);
  await done;
  timer.visible(false);
  timer.visible(true);
  expect(timer.scheduled.size).toBe(0);
});

it('propagates real engine errors immediately', async () => {
  const { startWasm } = await import('../src/wasm.js');
  const timer = clock();
  renderer.setWindowTitle.mockImplementation(() => {
    throw new Error('GPU unavailable');
  });
  await expect(startWasm(document.createElement('div'))).rejects.toThrow('GPU unavailable');
  expect(timer.scheduled.size).toBe(0);
});
