/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { StrangeServerError, type Login, type Volume } from '@kgx/desktop';
import type { Mount } from '@kgx/yuzu-host/node';
import { orNothing } from '@kgx/yuzu-registry/node';

const WORDS: Readonly<Record<string, string>> = {
  'smb-share': 'smb',
  sftp: 'sftp',
  ftp: 'ftp',
  ftps: 'ftps',
  dav: 'dav',
  'afp-volume': 'afp',
  nfs: 'nfs',
};
/** What the kernel itself reaches over a network. */
const REMOTE = /^(cifs|smb3|nfs4?|ncpfs|9p|fuse\.(sshfs|davfs2?|rclone|curlftpfs))$/;

export const isRemote = ({ type }: Mount): boolean => REMOTE.test(type);

/** A folder of `gvfs`, such as `smb-share:server=nas,share=films`, as a disk. */
export function shareOf(folder: string, name: string): Volume | null {
  const colon = name.indexOf(':');
  const scheme = WORDS[name.slice(0, colon)];
  if (scheme === undefined) return null;
  const parts = new Map(
    name
      .slice(colon + 1)
      .split(',')
      .map((part): [string, string] => {
        const at = part.indexOf('=');
        return [part.slice(0, at), unescape(part.slice(at + 1))];
      }),
  );
  const host = parts.get('server') ?? parts.get('host') ?? '';
  const share = parts.get('share') ?? parts.get('volume') ?? '';
  const user = parts.get('user');
  const path = join(folder, name);
  return {
    id: path,
    name: share || host,
    kind: 'network',
    path,
    ejectable: true,
    address: `${scheme}://${user === undefined ? '' : `${user}@`}${host}/${share}`,
  };
}

function unescape(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    // A lone percent sign is one.
    return text;
  }
}

export const readShares = async (folder: string): Promise<readonly Volume[]> =>
  ((await orNothing(readdir(folder))) ?? []).flatMap((name) => shareOf(folder, name) ?? []);

const SCHEMES = /^(smb|sftp|ssh|ftps?|davs?|nfs|afp):$/;
/** Nobody waits longer for a server that does not answer. */
const WAIT_MS = 45_000;

export interface GioOptions {
  readonly command?: string;
  readonly wait?: number;
  /** The person lets in a server that the system does not know. */
  readonly trusted?: boolean;
}

/**
 * Runs `gio`, and answers what it asks. It asks for the same thing again when the answer was not
 * taken, so the second time is the end. The password goes through a pipe: arguments of a program
 * are seen by all others.
 */
export function runGio(
  args: readonly string[],
  login?: Login,
  { command = 'gio', wait = WAIT_MS, trusted = false }: GioOptions = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: { ...process.env, LC_ALL: 'C' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const asked = new Set<string>();
    let failure: Error | undefined;
    let errors = '';
    let tail = '';
    let told = '';
    const stop = (message: string | Error): void => {
      failure ??= typeof message === 'string' ? new Error(message) : message;
      child.kill();
    };
    const timer = setTimeout(() => stop('The server does not answer.'), wait);
    const reply = (question: string, answer: string | undefined): void => {
      if (answer === undefined) return stop('This server wants a name and a password.');
      if (asked.has(question)) return stop('The server does not take this name and password.');
      asked.add(question);
      child.stdin.write(`${answer}\n`);
    };
    child.stdout.setEncoding('utf8').on('data', (part: string) => {
      tail = (tail + part).slice(-400);
      told = (told + part).slice(-4000);
      const question = /(User|Domain|Password)(?: \[([^\]]*)\])?: *$/.exec(tail);
      if (!question) {
        if (!/Choice: *$/.test(tail)) return;
        if (trusted && !asked.has('Choice')) reply('Choice', yesOf(told));
        else stop(new StrangeServerError(questionOf(told)));
        tail = '';
        return;
      }
      tail = '';
      if (question[1] === 'User') reply('User', login?.user);
      else if (question[1] === 'Domain') reply('Domain', question[2] ?? '');
      else reply('Password', login?.password);
    });
    child.stderr.setEncoding('utf8').on('data', (part: string) => (errors += part));
    // It may be gone before it has read the answer.
    child.stdin.on('error', () => undefined);
    child.once('error', (error) => {
      clearTimeout(timer);
      const missing = 'code' in error && error.code === 'ENOENT';
      reject(missing ? new Error('This computer has no `gio`, which reaches servers.') : error);
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (failure) reject(failure);
      else if (code === 0 || /already mounted/i.test(errors)) resolve();
      else {
        const said = errors.trim().split('\n').at(-1) ?? '';
        reject(new Error(said.replace(/^gio: /, '') || 'The server cannot be reached.'));
      }
    });
  });
}

/** What `gio` says before its choices: `[1] Log In Anyway`. */
function questionOf(told: string): string {
  const said = told.split(/^\[1\]/m)[0]?.trim() ?? '';
  return said || 'The system does not know this server.';
}

/** The number of the choice that goes on, which is never the one that gives up. */
const yesOf = (told: string): string =>
  [...told.matchAll(/^\[(\d+)\] (.*)$/gm)].find(
    ([, , label = '']) => !/cancel|no\b/i.test(label),
  )?.[1] ?? '1';

/** The address of a server as `gio` wants it. A password in it would be seen, so it stays out. */
export function addressOf(text: string, login?: Login): string {
  const url = URL.parse(text);
  if (!url || !SCHEMES.test(url.protocol) || url.hostname === '')
    throw new Error('Write an address such as smb://server/share.');
  if (url.password !== '') throw new Error('Write the password in its own field.');
  const scheme = url.protocol === 'ssh:' ? 'sftp:' : url.protocol;
  const user = login ? encodeURIComponent(login.user) : url.username;
  return `${scheme}//${user === '' ? '' : `${user}@`}${url.host}${url.pathname}`;
}
