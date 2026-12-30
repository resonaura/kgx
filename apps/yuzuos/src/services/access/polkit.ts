/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { userInfo } from 'node:os';
import type { SystemDialogsPort, SystemPromptAction } from '@kgx/desktop';
import { DBusError, Variant, type DBusConnection } from '@kgx/platform-desktop';
import { fields, number, plain, text } from '../bus.js';

const POLKIT = 'org.freedesktop.PolicyKit1';
const AUTHORITY = '/org/freedesktop/PolicyKit1/Authority';
const PATH = '/org/yuzuos/PolicyKit1/AuthenticationAgent';
/** Newer systems have the helper behind a socket, older ones as a program that may do more. */
const SOCKET = '/run/polkit/agent-helper.socket';
const HELPER = '/usr/lib/polkit-1/polkit-agent-helper-1';
const TRIES = 3;

const cancelled = (): DBusError =>
  new DBusError(`${POLKIT}.Error.Cancelled`, 'The person did not agree');

export interface Identity {
  readonly id: string;
  readonly name: string;
}

/** People of `/etc/passwd` by their number. */
export function readPasswd(raw: string): ReadonlyMap<number, Identity> {
  return new Map(
    raw.split('\n').flatMap((line) => {
      const [id = '', , uid = '', , about = ''] = line.split(':');
      if (id === '' || !/^\d+$/.test(uid)) return [];
      return [[Number(uid), { id, name: about.split(',')[0]?.trim() || id }] as const];
    }),
  );
}

/** Who may agree: the one who sits here if possible, and else the first who may. */
export function chooseIdentity(
  offered: unknown,
  people: ReadonlyMap<number, Identity>,
  own: number,
): Identity | undefined {
  const all = (Array.isArray(offered) ? offered : []).flatMap((one) => {
    const [kind, details] = Array.isArray(one) ? one : [];
    if (kind !== 'unix-user') return [];
    const uid = number(fields(details).uid);
    const person = people.get(uid);
    return person ? [{ uid, person }] : [];
  });
  return (all.find(({ uid }) => uid === own) ?? all[0])?.person;
}

/** What the helper says, of which each is a line with escapes of C. */
export function readLine(line: string): { readonly kind: string; readonly said: string } {
  const [, kind = '', said = ''] = /^([A-Z_]+) ?(.*)$/s.exec(line) ?? [];
  const escapes: Readonly<Record<string, string>> = { n: '\n', t: '\t', r: '\r' };
  return {
    kind,
    said: said.replaceAll(/\\([0-7]{1,3}|.)/g, (_, code: string) =>
      /^[0-7]/.test(code) ? String.fromCharCode(Number.parseInt(code, 8)) : (escapes[code] ?? code),
    ),
  };
}

/** One talk with the helper, line by line. */
interface Talk {
  readonly write: (text: string) => unknown;
  readonly destroy: () => unknown;
  readonly on: (event: 'data' | 'error' | 'close', listener: (what: unknown) => void) => unknown;
}

async function openHelper(user: string): Promise<Talk> {
  if (
    await access(SOCKET).then(
      () => true,
      () => false,
    )
  ) {
    const socket = connect({ path: SOCKET });
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('error', reject);
    });
    socket.write(`${user}\n`);
    return socket;
  }
  const child = spawn(HELPER, [user], { stdio: ['pipe', 'pipe', 'ignore'] });
  await new Promise<void>((resolve, reject) => {
    child.once('spawn', resolve);
    child.once('error', reject);
  });
  return {
    write: (text) => child.stdin.write(text),
    destroy: () => child.kill(),
    on: (event, listener) =>
      event === 'data' ? child.stdout.on(event, listener) : child.on(event, listener),
  };
}

export interface PolkitOptions {
  readonly bus: DBusConnection;
  readonly dialogs: SystemDialogsPort;
  /** The session of logind that the shell is in. */
  readonly session: string;
  readonly locale: string;
  readonly report: (message: string) => void;
  readonly helper?: (user: string) => Promise<Talk>;
  readonly people?: () => Promise<ReadonlyMap<number, Identity>>;
  readonly uid?: number;
}

interface Asking {
  readonly title: string;
  readonly message: string;
  readonly person: Identity;
  readonly signal: AbortSignal;
}

const ACTIONS: readonly SystemPromptAction[] = [
  { id: 'cancel', label: 'Cancel', variant: 'secondary' },
  { id: 'ok', label: 'Continue', variant: 'primary' },
];

/**
 * Asks the person when a program wants what only an administrator may do. The password goes to the
 * helper of Polkit and nowhere else; the helper checks it by PAM and tells the authority itself.
 */
export async function openPolkitAgent({
  bus,
  dialogs,
  session,
  locale,
  report,
  helper = openHelper,
  people = async () => readPasswd(await readFile('/etc/passwd', 'utf8')),
  uid = userInfo().uid,
}: PolkitOptions): Promise<() => void> {
  const running = new Map<string, AbortController>();

  /** One prompt, that goes away when the whole question does. */
  const ask = async (
    { title, message, person, signal }: Asking,
    said: string,
    secret: boolean | undefined,
  ): Promise<string | undefined> => {
    const before = new Set(dialogs.state().map(({ id }) => id));
    const answer = dialogs.present({
      title,
      description: [message, said].filter((part) => part !== '').join('\n\n'),
      actions: secret === undefined ? ACTIONS.slice(0, 1) : ACTIONS,
      ...(secret === undefined
        ? {}
        : {
            fields: [
              {
                id: 'answer',
                label: person.name,
                placeholder: 'Password',
                kind: secret ? 'password' : 'text',
              },
            ],
          }),
    });
    const id = dialogs.state().find((one) => !before.has(one.id))?.id;
    const leave = (): void => {
      if (id !== undefined) dialogs.dismiss(id);
    };
    if (signal.aborted) leave();
    signal.addEventListener('abort', leave, { once: true });
    const { action, values } = await answer;
    signal.removeEventListener('abort', leave);
    return action === 'ok' ? (values.answer ?? '') : undefined;
  };

  /** One talk with the helper. True when the password was right. */
  const talk = async (cookie: string, asking: Asking, first: string): Promise<boolean> => {
    const line = await helper(asking.person.id);
    const inner = new AbortController();
    const signal = AbortSignal.any([asking.signal, inner.signal]);
    try {
      return await new Promise<boolean>((resolve, reject) => {
        let rest = '';
        let told = first;
        // Of a finger or a key that is waited for, there is only something to say.
        let waiting: AbortController | undefined;
        const take = async (raw: string): Promise<void> => {
          const { kind, said } = readLine(raw);
          waiting?.abort();
          waiting = undefined;
          if (kind === 'SUCCESS') return resolve(true);
          if (kind === 'FAILURE') return resolve(false);
          if (kind === 'PAM_ERROR_MSG' || kind === 'PAM_TEXT_INFO') {
            told = said;
            const own = new AbortController();
            waiting = own;
            const both = AbortSignal.any([signal, own.signal]);
            await ask({ ...asking, signal: both }, said, undefined);
            if (!own.signal.aborted) reject(cancelled());
            return;
          }
          if (!kind.startsWith('PAM_PROMPT_ECHO_')) return;
          const secret = kind.endsWith('OFF');
          const usual = /^password:?\s*$/i.test(said.trim());
          const answer = await ask({ ...asking, signal }, usual ? told : said, secret);
          told = '';
          if (answer === undefined || /[\n\0]/.test(answer)) return reject(cancelled());
          line.write(`${answer}\n`);
        };
        line.on('data', (data) => {
          const lines = (rest + String(data)).split('\n');
          rest = lines.pop() ?? '';
          for (const one of lines) take(one).catch(reject);
        });
        line.on('error', reject);
        line.on('close', () => resolve(false));
        line.write(`${cookie}\n`);
      });
    } finally {
      inner.abort();
      line.destroy();
    }
  };

  const begin = async (args: readonly unknown[]): Promise<[]> => {
    const [, message, , , cookie, offered] = args.map(plain);
    const key = text(cookie);
    const person = chooseIdentity(offered, await people(), uid);
    if (!person) throw new DBusError(`${POLKIT}.Error.Failed`, 'Nobody here may agree');
    const control = new AbortController();
    running.set(key, control);
    const asking: Asking = {
      title: 'Administrator Access Required',
      message: text(message),
      person,
      signal: control.signal,
    };
    try {
      for (let at = 0; at < TRIES; at++) {
        const first = at === 0 ? '' : 'Incorrect password. Try again.';
        if (await talk(key, asking, first)) break;
        if (control.signal.aborted) throw cancelled();
      }
      // The helper has told the authority; the answer to this call says only that it is over.
      return [];
    } finally {
      running.delete(key);
    }
  };

  const unexport = bus.export(PATH, {
    name: `${POLKIT}.AuthenticationAgent`,
    methods: {
      BeginAuthentication: { in: 'sssa{ss}sa(sa{sv})', out: '', call: begin },
      CancelAuthentication: {
        in: 's',
        out: '',
        call: ([cookie]) => {
          running.get(text(cookie))?.abort();
          return [];
        },
      },
    },
  });
  const subject = ['unix-session', new Map([['session-id', new Variant('s', session)]])] as const;
  const call = (member: string, signature: string, body: readonly unknown[]) =>
    bus.call({
      destination: POLKIT,
      path: AUTHORITY,
      interface: `${POLKIT}.Authority`,
      member,
      signature,
      body,
    });
  const register = async (): Promise<void> => {
    await call('RegisterAuthenticationAgent', '(sa{sv})ss', [subject, locale, PATH]);
  };
  // An authority that starts anew knows no agent.
  const leave = await bus.subscribe(
    { interface: 'org.freedesktop.DBus', member: 'NameOwnerChanged', arg0: POLKIT },
    ([, , owner]) => {
      if (text(owner) !== '') register().catch((error: unknown) => report(String(error)));
    },
  );
  await register();
  return () => {
    for (const control of running.values()) control.abort();
    unexport();
    Promise.all([
      leave(),
      call('UnregisterAuthenticationAgent', '(sa{sv})s', [subject, PATH]),
    ]).catch((error: unknown) => report(String(error)));
  };
}

/** The agent of the session that the shell is in. */
export async function agentOfSession(
  bus: DBusConnection,
  env: Readonly<Record<string, string | undefined>>,
  dialogs: SystemDialogsPort,
  report: (message: string) => void,
): Promise<{ readonly port: null; readonly stop: () => void }> {
  const session = env.XDG_SESSION_ID;
  if (!session) throw new Error('This is no session of logind');
  const stop = await openPolkitAgent({ bus, dialogs, session, locale: env.LANG ?? 'C', report });
  return { port: null, stop };
}
