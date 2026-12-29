/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { shrinkPicture, type MailBody } from '@kgx/desktop/programs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { provideCanvas } from '../../src/host/canvas.js';
import { followAccounts } from '../../src/services/mail/here/accounts.js';
import { bodiesIn } from '../../src/services/mail/here/bodies.js';
import { chimeOf } from '../../src/services/mail/here/chime.js';
import { passwordsHere } from '../../src/services/mail/here/passwords.js';
import { isInside, pictureHere } from '../../src/services/mail/here/pictures.js';
import { message } from './given.js';

let folder: string;
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), 'yuzu-mail-test-'))));
afterEach(() => rmSync(folder, { recursive: true, force: true }));

describe('texts and files', () => {
  it('brings a file from the server once, and keeps it under a name of its own', async () => {
    const texts = new Map<string, MailBody>();
    const far = vi.fn(async () => new Uint8Array([1, 2, 3]));
    const bodies = bodiesIn(
      {
        body: async (id) => texts.get(id) ?? null,
        write: async (id, body) => void texts.set(id, body),
        forget: async (ids) => ids.forEach((id) => texts.delete(id)),
        search: async () => [],
      },
      join(folder, 'files'),
      far,
    );
    const one = { ...message, id: '../../../etc' };
    const file = { id: '../passwd', name: 'a.txt', type: 'text/plain', size: 3, inside: null };
    const both = await Promise.all([bodies.file(one, file), bodies.file(one, file)]);
    expect(both.map((bytes) => [...(bytes ?? [])])).toEqual([
      [1, 2, 3],
      [1, 2, 3],
    ]);
    expect([...((await bodies.file(one, file)) ?? [])]).toEqual([1, 2, 3]);
    expect(far).toHaveBeenCalledTimes(1);
    expect(readdirSync(folder)).toEqual(['files']);
    const [inside = ''] = readdirSync(join(folder, 'files'));
    expect(inside).toMatch(/^[0-9a-f]{40}$/);
    expect(statSync(join(folder, 'files', inside)).mode & 0o077).toBe(0);
    await bodies.remove([one.id]);
    expect(readdirSync(join(folder, 'files'))).toEqual([]);
  });
});

describe('pictures from elsewhere', () => {
  it('never reaches into the home, whichever way it is led there', async () => {
    for (const address of ['127.0.0.1', '10.1.2.3', '192.168.5.1', '172.20.0.1', '169.254.169.254'])
      expect(isInside(address), address).toBe(true);
    for (const address of ['::1', 'fd00::1', 'fe80::1', '::ffff:192.168.0.1'])
      expect(isInside(address), address).toBe(true);
    for (const address of ['93.184.216.34', '2606:4700::1111'])
      expect(isInside(address), address).toBe(false);
    const ask = vi.fn(async () => ({ to: 'https://192.168.5.1/admin' }));
    expect(await pictureHere('https://example.org/a.png', ask)).toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(await pictureHere('http://example.org/a.png', ask)).toBeNull();
    expect(await pictureHere('https://[::1]/a.png', ask)).toBeNull();
    expect(await pictureHere('file:///etc/passwd', ask)).toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
    // The real one looks the name up itself, and `localhost` is a name too.
    await expect(pictureHere('https://localhost:1/a.png')).rejects.toThrow('not out in the world');
  });

  it('makes large ones small', async () => {
    provideCanvas();
    const canvas = createCanvas(400, 200);
    const bytes = new Uint8Array(canvas.toBuffer('image/png'));
    const file = { name: 'a.png', type: 'image/png', bytes };
    const small = await shrinkPicture(file, 100);
    const { width, height } = await loadImage(small.bytes);
    expect([width, height, small.type]).toEqual([100, 50, 'image/png']);
    expect(await shrinkPicture(file, 1000)).toBe(file);
  });
});

it('keeps passwords in the keyring, each under its account', async () => {
  const all = new Map<string, string>();
  const passwords = passwordsHere(async (service, account) => {
    const key = `${service}/${account}`;
    return {
      getPassword: async () => all.get(key) ?? null,
      setPassword: async (password) => void all.set(key, password),
      deleteCredential: async () => all.delete(key),
    };
  });
  await passwords.keep('home', 'one');
  await passwords.keep('work', 'two');
  expect(await passwords.get('home')).toBe('one');
  await passwords.keep('home', null);
  await passwords.keep('never', null);
  expect([...all]).toEqual([['com.kazumigx.yuzuos/mail/work', 'two']]);
});

it('plays notes that are not too loud, and end in silence', () => {
  for (const what of ['sent', 'new'] as const) {
    const { samples } = chimeOf(what);
    expect(Math.max(...samples)).toBeGreaterThan(0.03);
    expect(Math.max(...samples)).toBeLessThan(0.3);
    expect(Math.abs(samples.at(-1) ?? 1)).toBeLessThan(0.001);
  }
});

it('shows the accounts of Mail in the settings, also those that come later', async () => {
  const file = join(folder, 'mail.db');
  const accounts = [{ id: 'a', name: 'Home', address: 'robin@example.org', on: true }];
  const open = vi.fn();
  const report = vi.fn();
  const connect = async () => ({ load: async () => accounts, close: async () => undefined });
  const { port, stop } = followAccounts({ file, open, report, connect, everyMs: 10 });
  await new Promise((done) => setTimeout(done, 40));
  expect(port.state()).toEqual([]);
  writeFileSync(file, 'x');
  await vi.waitFor(() => expect(port.state()).toEqual(accounts));
  port.open('a');
  expect(open).toHaveBeenCalledWith('a');
  expect(report).not.toHaveBeenCalled();
  stop();
});
