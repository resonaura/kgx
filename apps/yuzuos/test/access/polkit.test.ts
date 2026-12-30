/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { PassThrough } from 'node:stream';
import { createSystemDialogs } from '@kgx/desktop';
import type { DBusConnection, DBusInterface } from '@kgx/platform-desktop';
import { expect, it, vi } from 'vitest';
import {
  chooseIdentity,
  openPolkitAgent,
  readLine,
  readPasswd,
} from '../../src/services/access/polkit.js';

const PASSWD = 'root:x:0:0::/root:/bin/sh\nmika:x:1000:1000:Mika,,:/home/mika:/bin/zsh\nbroken\n';
const user = (uid: number) => ['unix-user', { uid }];

it('asks the one who sits here, and else the first who may', () => {
  const people = readPasswd(PASSWD);
  expect(chooseIdentity([user(0), user(1000)], people, 1000)?.name).toBe('Mika');
  expect(chooseIdentity([user(0)], people, 1000)?.id).toBe('root');
  expect(chooseIdentity([['unix-group', { gid: 1 }], user(7)], people, 1000)).toBeUndefined();
});

it('reads what the helper says', () => {
  expect(readLine('PAM_PROMPT_ECHO_OFF Password: ')).toEqual({
    kind: 'PAM_PROMPT_ECHO_OFF',
    said: 'Password: ',
  });
  expect(readLine('PAM_TEXT_INFO two\\nlines \\101').said).toBe('two\nlines A');
  expect(readLine('SUCCESS').kind).toBe('SUCCESS');
});

/** A helper that knows one password, and an authority that asks. */
async function agent(right: string) {
  let face: DBusInterface | undefined;
  const call = vi.fn(async () => []);
  const heard: string[] = [];
  const bus = {
    export: (_path: string, made: DBusInterface) => {
      face = made;
      return () => undefined;
    },
    subscribe: async () => async () => undefined,
    call,
  } satisfies Partial<DBusConnection>;
  const dialogs = createSystemDialogs();
  const stop = await openPolkitAgent({
    // The rest of a connection has no part in this.
    bus: Object.assign(Object.create(null), bus),
    dialogs,
    session: '3',
    locale: 'C',
    report: vi.fn(),
    uid: 1000,
    people: async () => readPasswd(PASSWD),
    helper: async () => {
      const [out, back] = [new PassThrough(), new PassThrough()];
      const talk = {
        on: out.on.bind(out),
        destroy: () => out.destroy(),
        write: (line: string) => back.write(line),
      };
      back.on('data', (data: Buffer) => {
        const line = String(data).trimEnd();
        heard.push(line);
        if (line === 'cookie') out.write('PAM_PROMPT_ECHO_OFF Password: \n');
        else out.end(line === right ? 'SUCCESS\n' : 'FAILURE\n');
      });
      return Object.assign(Object.create(null), talk);
    },
  });
  const { BeginAuthentication, CancelAuthentication } = face?.methods ?? {};
  const args = ['org.x', 'Change people', '', new Map(), 'cookie', [user(1000)]];
  return {
    dialogs,
    heard,
    stop,
    call,
    begin: async () => BeginAuthentication?.call(args, ':1.1'),
    cancel: () => CancelAuthentication?.call(['cookie'], ':1.1'),
  };
}

it('gives the password to the helper only, and asks again when it was wrong', async () => {
  const { begin, dialogs, heard, call } = await agent('right');
  expect(call).toHaveBeenCalledWith(
    expect.objectContaining({ member: 'RegisterAuthenticationAgent' }),
  );
  const over = begin();
  await vi.waitFor(() => expect(dialogs.state()).toHaveLength(1));
  const [first] = dialogs.state();
  expect(first).toMatchObject({ description: 'Change people', fields: [{ label: 'Mika' }] });
  dialogs.respond(first?.id ?? '', { action: 'ok', values: { answer: 'wrong' } });
  await vi.waitFor(() => expect(dialogs.state()[0]?.description).toContain('Incorrect password'));
  dialogs.respond(dialogs.state()[0]?.id ?? '', { action: 'ok', values: { answer: 'right' } });
  expect(await over).toEqual([]);
  expect(heard).toEqual(['cookie', 'wrong', 'cookie', 'right']);
  expect(dialogs.state()).toEqual([]);
});

it('says that the person did not agree, and takes the question away when nobody waits', async () => {
  const { begin, dialogs, cancel } = await agent('right');
  const over = begin();
  await vi.waitFor(() => expect(dialogs.state()).toHaveLength(1));
  dialogs.dismiss(dialogs.state()[0]?.id ?? '');
  await expect(over).rejects.toThrow('did not agree');
  const other = begin();
  await vi.waitFor(() => expect(dialogs.state()).toHaveLength(1));
  cancel();
  await expect(other).rejects.toThrow('did not agree');
  expect(dialogs.state()).toEqual([]);
});
