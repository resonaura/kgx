/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { takersOf } from '../../src/apps/takers.js';
import { readFileHere } from '../../src/host/dropped.js';
import { FileDrags } from '../../src/programs/drags.js';

const appOf = (id: string) => ({ id, name: id, categories: [], opens: [], system: false });

describe('files on their way out of a window', () => {
  it('are handed over once, where the pointer leaves it', () => {
    const drags = new FileDrags();
    const dragFiles = vi.fn();
    const out = drags.out({ width: 100, height: 80, dragFiles });
    expect(out(['/a'], { x: 50, y: 40 }, false)).toBe(false);
    expect(drags.own(['/a'])).toBe(false);
    expect(out(['/a', '/b'], { x: 101, y: 40 }, false)).toBe('away');
    expect(dragFiles).toHaveBeenCalledExactlyOnceWith(['/a', '/b']);
    expect(out(['/a', '/b'], null, false)).toBe(false);
    expect(drags.own(['/a', '/b'])).toBe(true);
    expect(drags.own(['/c'])).toBe(false);
  });

  it('stay where a window cannot give them away', () => {
    const out = new FileDrags().out({ width: 100, height: 80 });
    expect(out(['/a'], { x: -5, y: 40 }, false)).toBe(false);
  });
});

describe('files that were let go on a program', () => {
  let folder: string;
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'yuzu-drop-'));
  });
  afterEach(() => rm(folder, { recursive: true }));

  it('come as files of the web', async () => {
    const path = join(folder, 'a b.png');
    await writeFile(path, 'picture');
    const file = await readFileHere(path);
    expect([file.name, file.type, await file.text()]).toEqual(['a b.png', 'image/png', 'picture']);
  });

  it('say so where one is a folder', async () => {
    await expect(readFileHere(folder)).rejects.toThrow('is not a file');
  });
});

it('only what opens all of the files takes them', async () => {
  const able: Record<string, string[]> = {
    'image/png': ['viewer', 'photos'],
    'text/x': ['viewer'],
  };
  const opening = {
    typeOf: (path: string) => Promise.resolve(path.endsWith('png') ? 'image/png' : 'text/x'),
    appsFor: (kind: string) => Promise.resolve((able[kind] ?? []).map(appOf)),
  };
  expect(await takersOf(opening, ['/a.png'])).toEqual(['viewer', 'photos']);
  expect(await takersOf(opening, ['/a.png', '/b.x'])).toEqual(['viewer']);
});
