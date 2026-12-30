/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openPack } from '../../src/services/speech/pack.js';

const texts = { LICENSE: 'be kind', 'onnx/voice.onnx': 'a very large file' } as const;
const files = Object.entries(texts).map(([path, text]) => ({
  path,
  bytes: text.length,
  sha256: createHash('sha256').update(text).digest('hex'),
}));
let folder = '';
beforeEach(async () => void (folder = await mkdtemp(join(tmpdir(), 'pack-'))));
afterEach(() => rm(folder, { recursive: true }));

const server = (change: (path: string, text: string) => string = (_, text) => text) =>
  vi.fn(async (url: string, init: RequestInit): Promise<Response> => {
    const path = new URL(url).pathname.slice(1);
    const text = change(path, Object.entries(texts).find(([name]) => name === path)?.[1] ?? '');
    const from = Number(
      /bytes=(\d+)-/.exec(new Headers(init.headers).get('range') ?? '')?.[1] ?? 0,
    );
    return new Response(text.slice(from), { status: from > 0 ? 206 : 200 });
  });
const open = (fetch: ReturnType<typeof server>, report = vi.fn()) =>
  openPack({ folder, files, from: 'https://voices.test/', fetch, report });
const settled = (pack: Awaited<ReturnType<typeof openPack>>) =>
  vi.waitFor(() => {
    expect(pack.state().kind).not.toBe('getting');
    return pack.state();
  });

it('brings nothing by itself, and everything when it is asked', async () => {
  const fetch = server();
  const pack = await open(fetch);
  expect(pack.state()).toEqual({ kind: 'absent' });
  expect(fetch).not.toHaveBeenCalled();
  pack.get();
  expect(await settled(pack)).toEqual({ kind: 'here' });
  expect(await readFile(join(folder, 'onnx/voice.onnx'), 'utf8')).toBe(texts['onnx/voice.onnx']);
  // Another program sees that they are there.
  expect((await open(server())).state()).toEqual({ kind: 'here' });
});

it('goes on where it was', async () => {
  await mkdir(join(folder, 'onnx'));
  await writeFile(join(folder, 'onnx/voice.onnx.part'), 'a very ');
  const fetch = server();
  const pack = await open(fetch);
  pack.get();
  expect(await settled(pack)).toEqual({ kind: 'here' });
  const [, init] = fetch.mock.calls.find(([url]) => url.endsWith('voice.onnx')) ?? [];
  expect(new Headers(init?.headers).get('range')).toBe('bytes=7-');
  expect(await readFile(join(folder, 'onnx/voice.onnx'), 'utf8')).toBe(texts['onnx/voice.onnx']);
});

it('does not take a file that is not what it should be', async () => {
  const pack = await open(server((path, text) => (path === 'LICENSE' ? text : text.toUpperCase())));
  pack.get();
  expect(await settled(pack)).toEqual({ kind: 'failed', reason: 'broken' });
  expect(await readdir(join(folder, 'onnx'))).toEqual([]);
});

it('tells of a connection that ends early, and keeps what came', async () => {
  const pack = await open(server((path, text) => (path === 'LICENSE' ? text : text.slice(0, 4))));
  pack.get();
  expect(await settled(pack)).toEqual({ kind: 'failed', reason: 'network' });
  expect(await readdir(join(folder, 'onnx'))).toEqual(['voice.onnx.part']);
});

it('is thrown away with everything', async () => {
  const pack = await open(server());
  pack.get();
  await settled(pack);
  pack.remove();
  await vi.waitFor(() => expect(pack.state()).toEqual({ kind: 'absent' }));
  expect(await readdir(join(folder, 'onnx'))).toEqual([]);
});
