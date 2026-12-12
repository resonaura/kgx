/* SPDX-License-Identifier: Apache-2.0. */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LaunchQueue,
  MAX_PENDING_LAUNCHES,
  QuitListeners,
  parseSecondLaunch,
  type LaunchRequest,
} from '../src/port/lifecycle.js';
import { parseLaunchArguments, normalizeSchemes } from '../src/desktop/arguments.js';
import { userArguments } from '../src/electron/lifecycle.js';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const url = (value: string): LaunchRequest => ({ kind: 'url', url: value });

describe('LaunchQueue', () => {
  it('keeps requests for the first listener, after subscribe returns, in order', async () => {
    const queue = new LaunchQueue();
    queue.push(url('a://1'));
    queue.push(url('a://2'));
    const seen: LaunchRequest[] = [];
    let stop: (() => void) | undefined;
    stop = queue.subscribe((request) => {
      expect(stop).toBeTypeOf('function');
      seen.push(request);
    });
    queue.push(url('a://3'));
    expect(seen).toEqual([]);
    await tick();
    expect(seen).toEqual([url('a://1'), url('a://2'), url('a://3')]);
    queue.push(url('a://4'));
    expect(seen.at(-1)).toEqual(url('a://4'));
    stop();
    queue.push(url('a://5'));
    expect(seen).toHaveLength(4);
  });

  it('bounds what waits for a listener', async () => {
    const queue = new LaunchQueue();
    for (let i = 0; i < MAX_PENDING_LAUNCHES + 10; i++) queue.push(url(`a://${i}`));
    const seen: LaunchRequest[] = [];
    queue.subscribe((request) => seen.push(request));
    await tick();
    expect(seen).toHaveLength(MAX_PENDING_LAUNCHES);
  });

  it('gives every listener a request even when one throws', async () => {
    const queue = new LaunchQueue();
    const errors: unknown[] = [];
    const onError = (error: unknown) => errors.push(error);
    process.on('uncaughtException', onError);
    try {
      const second = vi.fn();
      queue.subscribe(() => {
        throw new Error('listener failed');
      });
      queue.subscribe(second);
      queue.push(url('a://x'));
      expect(second).toHaveBeenCalledWith(url('a://x'));
      await tick();
      expect(errors).toEqual([new Error('listener failed')]);
    } finally {
      process.off('uncaughtException', onError);
    }
  });
});

describe('QuitListeners', () => {
  it('awaits listeners, bounds a hung one and reports a failing one', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const listeners = new QuitListeners(30);
      const order: string[] = [];
      listeners.add(async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        order.push('slow');
      });
      listeners.add(() => new Promise<void>(() => {}));
      listeners.add(() => {
        throw new Error('failed');
      });
      const stop = listeners.add(() => {
        order.push('removed');
      });
      stop();
      const started = Date.now();
      await listeners.run();
      expect(order).toEqual(['slow']);
      expect(Date.now() - started).toBeLessThan(1_000);
      expect(errors).toHaveBeenCalledWith('A before-quit listener failed:', new Error('failed'));
    } finally {
      errors.mockRestore();
    }
  });
});

describe('parseSecondLaunch', () => {
  it('accepts arguments and a directory, and nothing else', () => {
    expect(parseSecondLaunch({ argv: ['a', 'b'], cwd: '/x' })).toEqual({
      argv: ['a', 'b'],
      cwd: '/x',
    });
    for (const value of [
      null,
      [],
      { argv: 'a', cwd: '/x' },
      { argv: [1], cwd: '/x' },
      { argv: [], cwd: 1 },
      { argv: Array.from({ length: 257 }, () => 'a'), cwd: '/x' },
      { argv: ['a'.repeat(32 * 1024 + 1)], cwd: '/x' },
    ])
      expect(() => parseSecondLaunch(value)).toThrow('Invalid second launch.');
  });
});

describe('launch arguments', () => {
  let directory: string;
  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'kgx-launch-'));
    await writeFile(join(directory, 'note.txt'), 'x');
    await mkdir(join(directory, 'folder'));
  });
  afterEach(() => rm(directory, { recursive: true, force: true }));

  it('finds registered deep links and existing files, and ignores the rest', () => {
    const file = join(directory, 'note.txt');
    const requests = parseLaunchArguments(
      [
        '--flag',
        'notes://open/1?x=y',
        'NOTES://upper',
        'other://ignored',
        'note.txt',
        file,
        'missing.txt',
        'folder',
        pathToFileURL(file).href,
        'file://remote-host/share/x.txt',
        'notes:',
        '',
      ],
      { schemes: ['notes:'], cwd: directory },
    );
    expect(requests).toEqual([
      { kind: 'url', url: 'notes://open/1?x=y' },
      { kind: 'url', url: 'NOTES://upper' },
      { kind: 'file', path: file },
      { kind: 'file', path: file },
      { kind: 'file', path: file },
      { kind: 'url', url: 'notes:' },
    ]);
  });

  it('skips the executable and the entry script', () => {
    const script = join(directory, 'note.txt');
    expect(parseLaunchArguments([script], { schemes: [], cwd: '/', skip: [script] })).toEqual([]);
  });

  it('treats a drive letter as a path, never as a scheme', () => {
    expect(() => normalizeSchemes(['c'])).toThrow('Invalid URL scheme');
    const isFile = vi.fn(() => false);
    expect(
      parseLaunchArguments(['D:\\docs\\a.txt'], { schemes: ['notes'], cwd: '/', isFile }),
    ).toEqual([]);
    expect(isFile).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed schemes', () => {
    expect(() => normalizeSchemes(['no spaces'])).toThrow('Invalid URL scheme');
    expect(() => normalizeSchemes(['1abc'])).toThrow('Invalid URL scheme');
    expect(normalizeSchemes(['Notes:', 'x-y.z+1'])).toEqual(['notes', 'x-y.z+1']);
  });

  it("drops Electron's app path after Chromium's flags", () => {
    const argv = ['/Electron', '--allow-file-access', '--type=x', '/app/main.cjs', 'a', '--b'];
    expect(userArguments(argv, false)).toEqual(['--allow-file-access', '--type=x', 'a', '--b']);
    expect(userArguments(['/App', 'notes://x'], true)).toEqual(['notes://x']);
    expect(userArguments(['/Electron'], false)).toEqual([]);
  });
});
