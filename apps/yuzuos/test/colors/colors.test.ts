/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { standardBytes, STANDARD_ENTRIES } from '@kgx/desktop';
import { openColors } from '../../src/services/colors/start.js';

const made = (id: string): Uint8Array => {
  const bytes = standardBytes(id);
  if (!bytes) throw new Error(`There is no profile ${id}.`);
  return bytes;
};
let root = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'yuzu-colors-'));
  await mkdir(join(root, 'system/deep'), { recursive: true });
  await writeFile(join(root, 'system/deep/Screen.icc'), made('p3'));
  await writeFile(join(root, 'system/notes.txt'), 'nothing');
  await writeFile(join(root, 'edid.icc'), made('srgb'));
});
afterEach(() => rm(root, { recursive: true, force: true }));

const DEVICE = '/org/freedesktop/ColorManager/devices/one';
/** A service that remembers what it was asked for. */
function colord() {
  const order = ['/profiles/edid'];
  const files: Record<string, string> = { '/profiles/edid': join(root, 'edid.icc') };
  const call = vi.fn(
    async (_path: string, member: string, _sign?: string, body: readonly unknown[] = []) => {
      const name = member.slice(member.lastIndexOf('.') + 1);
      const [first] = body;
      if (name === 'GetDevices') return [[DEVICE]];
      if (name === 'FindProfileByFilename') throw new Error('not found');
      if (name === 'CreateProfile') {
        const [, , about] = body;
        files['/profiles/new'] = about instanceof Map ? String(about.get('Filename')) : '';
        return ['/profiles/new'];
      }
      if (name === 'AddProfile') order.push(String(body[1]));
      if (name === 'MakeProfileDefault') {
        order.splice(order.indexOf(String(first)), 1);
        order.unshift(String(first));
      }
      return [];
    },
  );
  const properties = async (path: string) =>
    path === DEVICE
      ? { Kind: 'display', DeviceId: 'xrandr-One', Model: 'One', Vendor: 'Yuzu', Profiles: order }
      : {
          Filename: files[path],
          Metadata: path === '/profiles/edid' ? { DATA_source: 'edid' } : {},
        };
  return { call, properties };
}
const open = (service = colord()) => {
  const report = vi.fn();
  const own = join(root, 'own');
  const port = openColors({
    folders: [
      { path: join(root, 'system'), place: 'system' },
      { path: own, place: 'user' },
    ],
    own,
    service: async () => service,
    report,
  });
  return { port, service, report, own };
};
const added = ({ port }: ReturnType<typeof open>) =>
  port.state().profiles.slice(STANDARD_ENTRIES.length);

describe('the profiles of a computer', () => {
  it('are read out of their folders, and those of devices beside them', async () => {
    const colors = open();
    await colors.port.refresh();
    expect(added(colors).map(({ name, place, locked }) => [name, place, locked])).toEqual([
      ['Display P3', 'system', true],
      ['sRGB IEC61966-2.1', 'other', true],
    ]);
    const file = join(root, 'edid.icc');
    expect(colors.port.state().devices).toEqual([
      {
        id: 'xrandr-One',
        name: 'One',
        kind: 'display',
        model: 'Yuzu One',
        factory: file,
        current: file,
      },
    ]);
  });
  it('are there without the service', async () => {
    const report = vi.fn();
    const port = openColors({
      folders: [{ path: join(root, 'system'), place: 'system' }],
      own: join(root, 'own'),
      service: () => Promise.reject(new Error('no bus')),
      report,
    });
    await port.refresh();
    expect(port.state()).toMatchObject({ devices: [], reading: false });
    expect(port.state().profiles).toHaveLength(STANDARD_ENTRIES.length + 1);
    expect(report).toHaveBeenCalledOnce();
  });
  it('are added beside others of the same name, and only those are changed', async () => {
    const colors = open();
    const first = await colors.port.add('../My: Screen', made('p3'));
    const second = await colors.port.add('../My: Screen', made('srgb'));
    expect(await readdir(colors.own)).toEqual(['-My- Screen 2.icc', '-My- Screen.icc']);
    await colors.port.save(first, made('adobe'));
    expect(await colors.port.read(first)).toEqual(made('adobe'));
    await colors.port.remove(second);
    expect(await readdir(colors.own)).toEqual(['-My- Screen.icc']);
    const system = join(root, 'system/deep/Screen.icc');
    await expect(colors.port.save(system, made('srgb'))).rejects.toThrow('belongs to the system');
    await expect(colors.port.remove(system)).rejects.toThrow('belongs to the system');
    expect(await colors.port.read(system)).toEqual(made('p3'));
  });
  it('are told of when they cannot be read', async () => {
    await writeFile(join(root, 'system/broken.icc'), 'x');
    const colors = open();
    await colors.port.refresh();
    expect(added(colors).map(({ name, class: kind }) => [name, kind])).toContainEqual([
      'broken',
      '',
    ]);
  });
});

describe('the profile of a device', () => {
  it('is given to the service as a file, and the first one comes back', async () => {
    const colors = open();
    await colors.port.refresh();
    await colors.port.assign('xrandr-One', 'rec2020');
    const file = join(colors.own, 'Rec. ITU-R BT.2020-1.icc');
    expect(colors.port.state().devices[0]).toMatchObject({ current: file });
    expect(colors.service.call).toHaveBeenCalledWith(
      DEVICE,
      'org.freedesktop.ColorManager.Device.AddProfile',
      'so',
      ['hard', '/profiles/new'],
    );
    await colors.port.assign('xrandr-One', null);
    expect(colors.port.state().devices[0]).toMatchObject({ current: join(root, 'edid.icc') });
    await expect(colors.port.assign('other', 'srgb')).rejects.toThrow('not there any more');
  });
});
