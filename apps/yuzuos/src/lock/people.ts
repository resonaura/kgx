/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile, spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { mkdir, open, readFile, rename, writeFile } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { createValue, type Account } from '@kgx/desktop';
import type { PeoplePort, PeopleState, Person } from '@kgx/desktop/programs';
import { fields, number, text, texts, type Service } from '../services/bus.js';
import { openShared } from '../services/store.js';
import { managePeople, readGroups } from './manage.js';
import { isOwnPassword } from './password.js';

const PATH = '/org/freedesktop/Accounts';
export const ACCOUNTS = 'org.freedesktop.Accounts';
const FACE = ACCOUNTS;
const USER = `${FACE}.User`;
const ADMIN = 1;
const MOST_BYTES = 2_000_000;
const PICTURE = 'account-picture';
const KINDS = ['emoji', 'monogram', 'photo', 'animated'] as const;

/** A picture as a page takes it. Nothing but pictures is read, and no link is followed. */
export async function image(path: string): Promise<string | undefined> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > MOST_BYTES || stat.size < 12) return undefined;
    const bytes = await file.readFile();
    const mime =
      bytes.readUInt16BE(0) === 0xffd8
        ? 'jpeg'
        : bytes.readUInt32BE(0) === 0x89504e47
          ? 'png'
          : bytes.toString('ascii', 8, 12) === 'WEBP'
            ? 'webp'
            : undefined;
    return mime ? `data:image/${mime};base64,${bytes.toString('base64')}` : undefined;
  } finally {
    await file.close();
  }
}

/** What the person chose here. Without it the picture is the one that other systems keep. */
interface Look {
  readonly color?: string;
  readonly art?: Account['art'];
}
export function readLook(raw: string | null): Look | undefined {
  if (raw === null) return undefined;
  let all: unknown;
  try {
    all = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const { color, art } = fields(all);
  const { kind, text: letters, font, zoom, x, y } = fields(art);
  const known = KINDS.find((one) => one === kind);
  const part = (value: unknown, or: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(4, value)) : or;
  return {
    ...(typeof color === 'string' ? { color } : {}),
    ...(known
      ? {
          art: {
            kind: known,
            text: text(letters),
            font: text(font),
            zoom: part(zoom, 1),
            x: part(x, 0.5),
            y: part(y, 0.5),
          },
        }
      : {}),
  };
}

async function peopleOf(service: Service, own: string): Promise<readonly Person[]> {
  const [paths] = await service.call(PATH, `${FACE}.ListCachedUsers`);
  const rows = await Promise.all(
    texts(paths).map(async (path): Promise<readonly Person[]> => {
      const user = await service.properties(path, USER);
      const id = text(user.UserName);
      const shell = text(user.Shell);
      const closed = user.SystemAccount || user.Locked || !user.LocalAccount;
      if (closed || id === '' || /\/(false|nologin)$/.test(shell)) return [];
      const person: Person = {
        id,
        name: text(user.RealName) || id,
        shell,
        admin: number(user.AccountType) === ADMIN,
      };
      const kept = await image(join('/var/lib/AccountsService/icons', id)).catch(() => undefined);
      const face = join(userInfo().homedir, '.face');
      const avatar = kept ?? (id === own ? await image(face).catch(() => undefined) : undefined);
      return [avatar === undefined ? person : { ...person, avatar }];
    }),
  );
  return rows.flat();
}

/** `passwd` asks PAM, which knows how this computer keeps passwords. They go through a pipe. */
function passwd(program: string, current: string, next: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const child = spawn(program, [], { stdio: ['pipe', 'ignore', 'ignore'] });
    child.once('error', reject);
    child.once('exit', (code) => resolve(code === 0));
    child.stdin.on('error', () => undefined);
    child.stdin.end(`${current}\n${next}\n${next}\n`);
  });
}

export interface PeopleOptions {
  /** `AccountsService`, where it runs. */
  readonly service?: Service | undefined;
  /** Where the look of the account is kept. */
  readonly file: string;
  /** Tells whether a password is right, as the lock screen does. */
  readonly helper: string;
  readonly report: (message: string) => void;
  readonly pickPicture?: () => Promise<string | undefined>;
  readonly program?: string;
}

/** The people of this computer. What one program changes, the others see at once. */
export async function openPeople({
  service: given,
  file,
  helper,
  report,
  pickPicture,
  program = 'passwd',
}: PeopleOptions): Promise<{ readonly port: PeoplePort; readonly stop: () => void }> {
  const { username, uid } = userInfo();
  // The first question starts the service. A computer may well have none.
  const service =
    given &&
    (await given.call(PATH, `${FACE}.ListCachedUsers`).then(
      () => given,
      (error: unknown) => report(`Accounts: ${String(error)}`),
    ));
  const picture = join(dirname(file), PICTURE);
  const kept = openShared(file, report);
  const state = createValue<PeopleState>({ me: { id: username, name: username }, others: [] });
  const read = async (): Promise<void> => {
    const all = service ? await peopleOf(service, username) : [];
    const found = all.find(({ id }) => id === username) ?? { id: username, name: username };
    const look = readLook(kept.load());
    const { avatar: _, ...plain } = found;
    const isPicture = look?.art?.kind === 'photo' || look?.art?.kind === 'animated';
    const avatar = isPicture ? await image(picture).catch(() => undefined) : undefined;
    const me = look ? { ...plain, ...look, ...(avatar === undefined ? {} : { avatar }) } : found;
    const names = new Set([username, ...all.map(({ id }) => id)]);
    const groups = service ? readGroups(await readFile('/etc/group', 'utf8'), names) : [];
    state.set(() => ({ me, others: all.filter(({ id }) => id !== username), groups }));
  };
  const again = (): void => void read().catch((error: unknown) => report(String(error)));
  const stops = [kept.watch(again)];
  if (service)
    stops.push(
      await service.follow(read, report, [
        [USER, 'Changed'],
        [FACE, 'UserAdded'],
        [FACE, 'UserDeleted'],
      ]),
    );
  else await read();

  const change = async (member: string, value: string): Promise<void> => {
    if (!service) throw new Error('There is no service of accounts');
    const [path] = await service.call(PATH, `${FACE}.FindUserById`, 'x', [BigInt(uid)]);
    await service.call(text(path), `${USER}.${member}`, 's', [value]);
  };
  return {
    stop: () => stops.forEach((stop) => stop()),
    port: {
      state: state.state,
      subscribe: state.subscribe,
      ...(pickPicture ? { pickPicture } : {}),
      ...(service ? { manager: managePeople({ service, read, report }) } : {}),
      rename: async (name) => {
        try {
          await change('SetRealName', name);
          await read();
        } catch (error) {
          report(`Account: ${String(error)}`);
          throw new Error('The name was not saved.');
        }
      },
      setPicture: async ({ avatar, art, color }) => {
        await mkdir(dirname(file), { recursive: true, mode: 0o700 });
        if (avatar !== undefined) {
          const [, coded] = /^data:image\/(?:png|jpeg|webp);base64,(.+)$/s.exec(avatar) ?? [];
          if (coded === undefined) throw new Error('Not a picture');
          const bytes = Buffer.from(coded, 'base64');
          if (bytes.length > MOST_BYTES) throw new Error('The picture is too large');
          await writeFile(`${picture}.new`, bytes, { mode: 0o600 });
          await rename(`${picture}.new`, picture);
        }
        kept.save(JSON.stringify({ color, art }));
        await read();
      },
      verify: (password) => isOwnPassword(helper, password),
      changePassword: async (current, next) => {
        if (/[\n\r\0]/.test(next) || next.length > 1024)
          throw new Error('Choose a password of up to 256 characters.');
        if (!(await isOwnPassword(helper, current)))
          throw new Error('Incorrect password. Try again.');
        if (!(await passwd(program, current, next)))
          throw new Error(
            'The new password was not accepted. Choose a longer or a less common one.',
          );
      },
    },
  };
}

const run = promisify(execFile);
/** Any picture that the media tools read, no larger than an account needs. */
export async function smallPicture(path: string): Promise<string> {
  const size = "scale='min(640,iw)':-2:flags=lanczos";
  const { stdout } = await run(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      path,
      '-frames:v',
      '1',
      '-vf',
      size,
      '-c:v',
      'png',
      '-f',
      'image2pipe',
      '-',
    ],
    { encoding: 'buffer', maxBuffer: 16_000_000, timeout: 20_000 },
  );
  return `data:image/png;base64,${stdout.toString('base64')}`;
}
