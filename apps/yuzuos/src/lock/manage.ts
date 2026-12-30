/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import type { Group, PeopleManager } from '@kgx/desktop/programs';
import { text, type Service } from '../services/bus.js';

const FACE = 'org.freedesktop.Accounts';
const PATH = '/org/freedesktop/Accounts';
/** People take their time to find a password. */
const LONG_MS = 5 * 60_000;
const FIRST_GROUP = 1000;
const LAST_GROUP = 59_999;
const NAME = /^[a-z_][a-z0-9_-]{0,30}$/;

/** Groups that people have made, without those that each person has alone. */
export function readGroups(raw: string, people: ReadonlySet<string>): readonly Group[] {
  return raw.split('\n').flatMap((line) => {
    const [id = '', , gid = '', members = ''] = line.split(':');
    const number = Number(gid);
    if (id === '' || people.has(id) || !(number >= FIRST_GROUP && number <= LAST_GROUP)) return [];
    return [{ id, members: members.split(',').filter((one) => one !== '') }];
  });
}

/** Runs a program with what it reads, and gives what it says. */
function run(command: string, args: readonly string[], input = ''): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let [out, wrong] = ['', ''];
    child.stdout.on('data', (data: Buffer) => (out += String(data)));
    child.stderr.on('data', (data: Buffer) => (wrong += String(data)));
    child.stdin.on('error', () => undefined);
    child.once('error', reject);
    child.once('close', (code) =>
      code === 0 ? resolve(out) : reject(new Error(`${command} ${code}: ${wrong.trim()}`)),
    );
    child.stdin.end(input);
  });
}

/** The password as this computer keeps it. It goes through a pipe, never on a command line. */
async function hashed(password: string, by: typeof run): Promise<string> {
  if (/[\n\r\0]/.test(password) || password === '' || password.length > 256)
    throw new Error('Choose a password of up to 256 characters.');
  return (await by('openssl', ['passwd', '-6', '-stdin'], `${password}\n`)).trim();
}

export interface ManageOptions {
  readonly service: Service;
  readonly read: () => Promise<void>;
  readonly report: (message: string) => void;
  /** Runs a program with what it reads, and gives what it says. */
  readonly run?: (command: string, args: readonly string[], input?: string) => Promise<string>;
}

/** Changes the people of this computer. Polkit asks for the password of an administrator. */
export function managePeople({
  service,
  read,
  report,
  run: by = run,
}: ManageOptions): PeopleManager {
  const call = (path: string, member: string, signature: string, body: readonly unknown[]) =>
    service.call(path, `${FACE}.${member}`, signature, body, LONG_MS);
  const pathOf = async (id: string): Promise<string> =>
    text((await call(PATH, 'FindUserByName', 's', [id]))[0]);
  const kind = (admin: boolean): number => (admin ? 1 : 0);
  /** Says plainly what a person can do something about, and keeps the rest for the log. */
  const attempt = async (step: () => Promise<void>): Promise<void> => {
    try {
      await step();
    } catch (error) {
      const why = String(error);
      report(`People: ${why}`);
      if (/PermissionDenied|NotAuthorized|pkexec 12[67]/.test(why))
        throw new Error('Nothing was changed. It needs the password of an administrator.');
      if (/UserExists|already exists/.test(why)) throw new Error('This name is already taken.');
      if (error instanceof Error && error.message.startsWith('Choose ')) throw error;
      throw new Error('This could not be changed.');
    } finally {
      await read();
    }
  };
  const group = (args: readonly string[]): Promise<void> =>
    attempt(async () => {
      await by('pkexec', args);
    });
  const named = (id: string): string => {
    if (!NAME.test(id)) throw new Error('Choose a name of small Latin letters and digits.');
    return id;
  };
  return {
    asks: false,
    add: ({ id, name, password, admin }) =>
      attempt(async () => {
        const secret = await hashed(password, by);
        const [path] = await call(PATH, 'CreateUser', 'ssi', [named(id), name, kind(admin)]);
        await call(text(path), 'User.SetPassword', 'ss', [secret, '']);
      }),
    change: (id, { name, admin, password }) =>
      attempt(async () => {
        const secret = password === undefined ? undefined : await hashed(password, by);
        const path = await pathOf(id);
        if (name !== undefined) await call(path, 'User.SetRealName', 's', [name]);
        if (admin !== undefined) await call(path, 'User.SetAccountType', 'i', [kind(admin)]);
        if (secret !== undefined) await call(path, 'User.SetPassword', 'ss', [secret, '']);
      }),
    remove: (id, keepFiles) =>
      attempt(async () => {
        const uid = (await service.properties(await pathOf(id), `${FACE}.User`)).Uid;
        if (typeof uid !== 'bigint' && typeof uid !== 'number') throw new Error(`No ${id}`);
        await call(PATH, 'DeleteUser', 'xb', [BigInt(uid), !keepFiles]);
      }),
    groups: {
      add: (id) => group(['groupadd', '--', named(id)]),
      remove: (id) => group(['groupdel', '--', named(id)]),
      setMembers: (id, members) =>
        group(['gpasswd', '-M', members.map(named).join(','), '--', named(id)]),
    },
  };
}
