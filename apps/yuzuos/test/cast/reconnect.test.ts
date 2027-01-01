/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import { createUnixRpcClient } from '../../src/services/continuity/ipc.js';

const dial = vi.hoisted(() => vi.fn());
vi.mock('node:net', () => ({ createConnection: dial }));

afterEach(() => {
  vi.useRealTimers();
  dial.mockReset();
});

it('retires a failed subscription once and cancels retries when the window closes', () => {
  vi.useFakeTimers();
  const first = Object.assign(new EventEmitter(), { destroy: vi.fn() });
  const second = Object.assign(new EventEmitter(), { destroy: vi.fn(), write: vi.fn() });
  dial.mockReturnValueOnce(first).mockReturnValue(second);
  const event = vi.fn();
  const stop = createUnixRpcClient({ socketPath: 'mirror.sock' }).subscribe(event);
  first.emit('error', new Error('refused'));
  first.emit('close');
  vi.advanceTimersByTime(1500);
  expect(dial).toHaveBeenCalledTimes(2);
  second.emit('connect');
  second.emit('data', Buffer.from('{"event":"status"}\n'));
  expect(event).toHaveBeenCalledTimes(1);
  second.emit('close');
  stop();
  vi.advanceTimersByTime(30000);
  expect(dial).toHaveBeenCalledTimes(2);
});
