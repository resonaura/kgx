/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, it, vi } from 'vitest';
import { openPeople, readLook } from '../../src/lock/people.js';

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'people-'));
});
const script = (name: string, body: string): string => {
  const path = join(folder, name);
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return path;
};
const people = async (program = 'false') =>
  openPeople({
    file: join(folder, 'account.json'),
    helper: script('pam', '[ "$(cat)" = old ]'),
    report: vi.fn(),
    program,
  });

it('keeps how the account looks, and another program sees it', async () => {
  const one = await people();
  const other = await people();
  const art = { kind: 'emoji', text: '🌸', font: 'Inter', zoom: 1, x: 0.5, y: 0.5 } as const;
  await one.port.setPicture({ id: 'x', name: 'x', color: 'hueRose', art });
  expect(one.port.state().me).toMatchObject({ color: 'hueRose', art });
  await vi.waitFor(() => expect(other.port.state().me.color).toBe('hueRose'), 3000);
  await one.port.setPicture({
    id: 'x',
    name: 'x',
    avatar: PIXEL,
    art: { ...art, kind: 'photo', text: '' },
  });
  expect(one.port.state().me.avatar).toBe(PIXEL);
  await expect(
    one.port.setPicture({ id: 'x', name: 'x', avatar: 'data:text/html;base64,AAAA' }),
  ).rejects.toThrow('Not a picture');
  one.stop();
  other.stop();
});

it('changes the password only for one who knows it, and through a pipe', async () => {
  const seen = join(folder, 'seen');
  const { port, stop } = await people(script('passwd', `cat > "${seen}"`));
  await expect(port.changePassword('wrong', 'new one', '')).rejects.toThrow('Incorrect password');
  await expect(port.changePassword('old', 'a\nb', '')).rejects.toThrow();
  await port.changePassword('old', 'new one', '');
  expect(readFileSync(seen, 'utf8')).toBe('old\nnew one\nnew one\n');
  stop();
  const refused = await people(script('no', 'cat > /dev/null; exit 1'));
  await expect(refused.port.changePassword('old', '1', '')).rejects.toThrow('was not accepted');
  refused.stop();
});

it('reads a look with care', () => {
  expect(readLook(null)).toBeUndefined();
  expect(readLook('{')).toBeUndefined();
  expect(readLook('{"color":7,"art":{"kind":"script","zoom":1e9}}')).toEqual({});
  expect(readLook('{"art":{"kind":"photo","zoom":1e9}}')?.art?.zoom).toBe(4);
});
