// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import * as React from 'react';
import { expect, it, vi } from 'vitest';
import { fileDesign, fileSvg } from '../../src/programs/media/art/files.js';
import { withThumbnails } from '../../src/programs/media/shown.js';
import { screen } from '../fixtures/screen.js';
import type { FileEntry } from '@kgx/ui';
import { volumeSvg } from '@kgx/shell';

it('distinguishes file designs, preserves the system engraving and isolates untrusted names', () => {
  expect(fileDesign('Lecture.M4A')).toBe('audio');
  expect(fileDesign('readme.pdf.zip')).toBe('archive');
  expect(fileSvg(fileDesign('<script>.pdf'))).not.toContain('<script>');
  expect(volumeSvg('system')).not.toEqual(volumeSvg('YuzuOS'));
  expect(volumeSvg('system')).not.toEqual(volumeSvg('external'));
  expect(volumeSvg('system')).toContain('#dadada');
});

it('only loads on activation, pauses, resumes, and stops on unmount, with no nested file open', async () => {
  const read = vi.fn();
  const signals: AbortSignal[] = [];
  const play = vi.fn(
    (_time: number, signal: AbortSignal) =>
      new Promise<void>((resolve) => {
        signals.push(signal);
        signal.addEventListener('abort', () => resolve(), { once: true });
      }),
  );
  const openAudio = vi.fn(async () => ({ duration: 90, play }));
  const entries: FileEntry[] = [
    { type: 'file', id: '1', name: 'Song.m4a', parentId: '/', cloudStatus: 'downloaded' },
    { type: 'file', id: '2', name: 'Cloud.mp3', parentId: '/', cloudStatus: 'cloud' },
  ];
  const disk = withThumbnails(
    { rootId: '/', list: async () => ({ path: [], entries }) },
    { read, openAudio, moviePath: () => '/file.m4a' },
  );
  const result = await disk.list('/', { signal: new AbortController().signal });
  const onClick = vi.fn();
  const page = screen(
    <button onClick={onClick}>
      {result.entries.map((entry) => (
        <React.Fragment key={entry.id}>
          {typeof entry.icon === 'function' && entry.icon(64)}
        </React.Fragment>
      ))}
    </button>,
  );
  const wait = async () =>
    React.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
  try {
    const icons = page.all('[data-kgx-kind="file-audio"]');
    expect(icons).toHaveLength(1);
    const icon = icons[0];
    if (!icon) throw new Error('missing audio icon');
    page.pointer(icon, 'mouseover', 0, 0);
    expect(openAudio).not.toHaveBeenCalled();
    page.click(page.named('Play'));
    await wait();
    await wait();
    expect(play).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
    page.click(page.named('Pause'));
    expect(signals[0]?.aborted).toBe(true);
    page.click(page.named('Play'));
    await wait();
    expect(signals).toHaveLength(2);
    expect(read).not.toHaveBeenCalled();
  } finally {
    page.close();
  }
  expect(signals[1]?.aborted).toBe(true);
});

it('tries a native poster but never reads a known oversized movie for a tile', async () => {
  const entry: FileEntry = {
    id: '/big.mov',
    name: 'big.mov',
    parentId: '/',
    type: 'file',
    size: 4_000_000_000,
  };
  const read = vi.fn();
  const moviePoster = vi.fn(async () => null);
  const disk = withThumbnails(
    { rootId: '/', list: async () => ({ path: [], entries: [entry] }) },
    { read, moviePoster, moviePath: (id) => id },
  );
  const { entries } = await disk.list('/', { signal: new AbortController().signal });
  const icon = entries[0]?.icon;
  if (typeof icon !== 'function') throw new Error('Missing tile');
  const page = screen(icon(64));
  try {
    await React.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 35));
    });
    expect(moviePoster).toHaveBeenCalledWith('/big.mov', 320);
    expect(read).not.toHaveBeenCalled();
  } finally {
    page.close();
  }
});
