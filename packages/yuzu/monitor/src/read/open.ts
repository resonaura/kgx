/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { OpenThings, SocketStat } from '@kgx/desktop/programs';
import { fieldsOf, linkOf, namesIn, textOf, type Roots } from './files.js';

const STATES: Readonly<Record<string, string>> = {
  '01': 'established',
  '02': 'connecting',
  '03': 'connecting',
  '04': 'closing',
  '05': 'closing',
  '06': 'closing',
  '07': 'closed',
  '08': 'closing',
  '09': 'closing',
  '0A': 'listening',
  '0B': 'closing',
};

/** `0100007F:0050` is 127.0.0.1:80. The kernel writes each four bytes as a number of its machine. */
export function addressOf(text: string): string {
  const [host = '', port = ''] = text.split(':');
  const bytes = (host.match(/.{8}/g) ?? []).flatMap((part) =>
    (part.match(/../g) ?? []).toReversed().map((byte) => Number.parseInt(byte, 16)),
  );
  const number = Number.parseInt(port, 16);
  if (bytes.length === 4) return `${bytes.join('.')}:${number}`;
  const words = Array.from({ length: 8 }, (_, index) =>
    ((bytes[index * 2] ?? 0) * 256 + (bytes[index * 2 + 1] ?? 0)).toString(16),
  );
  // An address knows how to be written short.
  return `${new URL(`http://[${words.join(':')}]`).hostname}:${number}`;
}

const nowhere = (address: string): boolean => /^(0\.0\.0\.0|\[::\]):0$/.test(address);

function socketsOf(folder: string, inodes: ReadonlySet<string>): readonly SocketStat[] {
  const found: SocketStat[] = [];
  for (const [file, protocol] of [
    ['tcp', 'tcp'],
    ['tcp6', 'tcp'],
    ['udp', 'udp'],
    ['udp6', 'udp'],
  ] as const) {
    for (const line of (textOf(`${folder}/net/${file}`) ?? '').split('\n').slice(1)) {
      const words = line.trim().split(/\s+/);
      if (!inodes.has(words[9] ?? '')) continue;
      const remote = addressOf(words[2] ?? '');
      found.push({
        protocol,
        local: addressOf(words[1] ?? ''),
        remote: nowhere(remote) ? null : remote,
        state: protocol === 'tcp' ? (STATES[words[3] ?? ''] ?? null) : null,
      });
    }
  }
  for (const line of (textOf(`${folder}/net/unix`) ?? '').split('\n').slice(1)) {
    const words = line.trim().split(/\s+/);
    if (!inodes.has(words[6] ?? '')) continue;
    // One without a path is a pair that only its two ends know.
    if (words[7] === undefined) continue;
    found.push({
      protocol: 'unix',
      local: words.slice(7).join(' '),
      remote: null,
      state: words[5] === '03' ? 'established' : words[3] === '00010000' ? 'listening' : null,
    });
  }
  return found;
}

export function readOpen({ proc }: Roots, pid: number): OpenThings {
  const folder = `${proc}/${pid}`;
  const names = namesIn(`${folder}/fd`);
  if (!names) return { files: [], libraries: [], sockets: [], denied: true };
  const links = names.map((name) => linkOf(`${folder}/fd/${name}`)).filter((link) => link !== null);
  const inodes = new Set(
    links
      .map((link) => /^socket:\[(\d+)\]$/.exec(link)?.[1])
      .filter((inode) => inode !== undefined),
  );
  const mapped = (textOf(`${folder}/maps`) ?? '')
    .split('\n')
    .map((line) => /\s(\/\S.*)$/.exec(line)?.[1])
    .filter((path) => path !== undefined);
  const sorted = (paths: readonly string[]): readonly string[] => [...new Set(paths)].toSorted();
  return {
    files: sorted(links.filter((link) => link.startsWith('/'))),
    libraries: sorted(mapped.filter((path) => /\.so(\.|$)/.test(path))),
    sockets: socketsOf(folder, inodes),
    denied: false,
  };
}

const MANY_THREADS = 200;

/** What each thread does at two moments a second apart. */
export async function readSample(
  { proc }: Roots,
  pid: number,
  statOf: (text: string) => {
    readonly name: string;
    readonly state: string;
    readonly cpuMs: number;
  },
  wait: (ms: number) => Promise<void>,
): Promise<string> {
  const folder = `${proc}/${pid}`;
  const tasks = (namesIn(`${folder}/task`) ?? []).slice(0, MANY_THREADS);
  const times = () => new Map(tasks.map((task) => [task, textOf(`${folder}/task/${task}/stat`)]));
  const before = times();
  await wait(1000);
  const after = times();
  const status = fieldsOf(textOf(`${folder}/status`) ?? '');
  if (status.size === 0) throw new Error(`There is no process ${pid}.`);
  const lines = tasks.flatMap((task) => {
    const [old, now] = [before.get(task), after.get(task)];
    if (!old || !now) return [];
    const { name, state, cpuMs } = statOf(now);
    const place = textOf(`${folder}/task/${task}/wchan`)?.trim();
    return [
      [
        task.padStart(8),
        `${((cpuMs - statOf(old).cpuMs) / 10).toFixed(0)}%`.padStart(5),
        state.padEnd(9),
        name.padEnd(16),
        place && place !== '0' ? place : '',
      ]
        .join('  ')
        .trimEnd(),
    ];
  });
  return [
    `Process:  ${status.get('Name') ?? ''} [${pid}]`,
    `Parent:   ${status.get('PPid') ?? ''}`,
    `Threads:  ${status.get('Threads') ?? ''}`,
    '',
    '  Thread    CPU  State      Name              Waits in',
    ...lines,
  ].join('\n');
}
