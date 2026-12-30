/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it, vi } from 'vitest';
import { managePeople, readGroups } from '../../src/lock/manage.js';
import type { Service } from '../../src/services/bus.js';

const PERSON = '/org/freedesktop/Accounts/User1001';

function manager(over: { fail?: string } = {}) {
  const calls: unknown[][] = [];
  const service = {
    call: async (path: string, member: string, _signature?: string, body?: readonly unknown[]) => {
      calls.push([path.split('/').at(-1), member.split('.').at(-1), ...(body ?? [])]);
      if (over.fail) throw new Error(over.fail);
      return [PERSON];
    },
    properties: async () => ({ Uid: 1001n }),
  } satisfies Partial<Service>;
  const run = vi.fn(
    async (_command: string, _args: readonly string[], _input?: string) => 'HASH\n',
  );
  const read = vi.fn(async () => undefined);
  const port = managePeople({
    service: Object.assign(Object.create(null), service),
    read,
    report: vi.fn(),
    run,
  });
  return { calls, run, read, port };
}

it('finds the groups that people made', () => {
  const raw = 'root:x:0:\nmika:x:1000:\nfamily:x:1005:mika,aoi\nnobody:x:65534:\n';
  expect(readGroups(raw, new Set(['mika']))).toEqual([{ id: 'family', members: ['mika', 'aoi'] }]);
});

it('adds a person, whose password no command line shows', async () => {
  const { port, calls, run, read } = manager();
  await port.add({ id: 'aoi', name: 'Aoi', password: 'secret', admin: true }, '');
  expect(run).toHaveBeenCalledWith('openssl', ['passwd', '-6', '-stdin'], 'secret\n');
  expect(calls).toEqual([
    ['Accounts', 'CreateUser', 'aoi', 'Aoi', 1],
    ['User1001', 'SetPassword', 'HASH', ''],
  ]);
  expect(read).toHaveBeenCalled();
  await expect(
    port.add({ id: '--root', name: 'x', password: 'x', admin: false }, ''),
  ).rejects.toThrow('small Latin letters');
  await expect(
    port.add({ id: 'x', name: 'x', password: 'a\nb', admin: false }, ''),
  ).rejects.toThrow('Choose a password');
});

it('keeps the files of who is removed when it was asked to', async () => {
  const { port, calls } = manager();
  await port.remove('aoi', true, '');
  expect(calls.at(-1)).toEqual(['Accounts', 'DeleteUser', 1001n, false]);
});

it('says plainly when nobody agreed', async () => {
  const { port } = manager({ fail: 'org.freedesktop.Accounts.Error.PermissionDenied: no' });
  await expect(port.change('aoi', { name: 'A' }, '')).rejects.toThrow(
    'password of an administrator',
  );
});

it('changes groups as an administrator does', async () => {
  const { port, run } = manager();
  await port.groups?.setMembers('family', ['mika', 'aoi']);
  expect(run).toHaveBeenCalledWith('pkexec', ['gpasswd', '-M', 'mika,aoi', '--', 'family']);
});
