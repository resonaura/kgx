/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ProcessState, ProcessStat } from '@kgx/desktop/programs';
import { basename } from 'node:path';
import { bytesIn, fieldsOf, linkOf, namesIn, numberIn, textOf, type Roots } from './files.js';
import { GpuClients, type GpuUse } from './gpu.js';
import { machineOf } from './image.js';
import { People } from './people.js';
import { TICK_MS } from './system.js';

const STATES: Readonly<Record<string, ProcessState>> = {
  R: 'running',
  S: 'sleeping',
  D: 'waiting',
  T: 'stopped',
  t: 'stopped',
  Z: 'zombie',
  X: 'zombie',
  I: 'idle',
};

/** The fields of `stat`. The name is in brackets and may have any sign in it, also a bracket. */
export function statOf(text: string) {
  const end = text.lastIndexOf(')');
  const words = text
    .slice(end + 2)
    .trim()
    .split(' ');
  // The first word here is the third field of the manual.
  const field = (index: number): number => Number(words[index - 3]) || 0;
  return {
    name: text.slice(text.indexOf('(') + 1, end),
    state: STATES[words[0] ?? ''] ?? 'sleeping',
    parent: field(4),
    minorFaults: field(10),
    majorFaults: field(12),
    cpuMs: (field(14) + field(15)) * TICK_MS,
    nice: field(19),
    threads: field(20),
    startedMs: field(22) * TICK_MS,
  };
}

const UNIT = /\/app-(?:[^/]*-)?([^/-]+)-\d+\.scope$|\/app-([^/@]+)@[^/]*\.service$/;

/** The name that a program of the desktop has in the unit that was made for it. */
export function unitApp(cgroup: string): string | undefined {
  const found = UNIT.exec(cgroup);
  const name = found?.[1] ?? found?.[2];
  return name?.replace(/\\x([0-9a-f]{2})/g, (_, code: string) =>
    String.fromCharCode(Number.parseInt(code, 16)),
  );
}

const HOST = /(?:^|\/)(?:yuzu-host|host\/main\.tsx)$/;

/** The bundle that a host runs: the word after it, or the one that it lies in itself. */
export function bundleIn(words: readonly string[]): string | undefined {
  const at = words.findIndex((word) => HOST.test(word));
  if (at < 0) return undefined;
  const given = words[at + 1]?.replace(/\/$/, '');
  if (given?.endsWith('.app')) return given;
  return /^(.*?\.app)\/Contents\//.exec(words[at] ?? '')?.[1];
}

/** The longer name: the kernel keeps only fifteen signs of it. */
function nameOf(short: string, words: readonly string[], path: string | null): string {
  for (const long of [basename(path?.replace(/ \(deleted\)$/, '') ?? ''), basename(words[0] ?? '')])
    if (short.length === 15 && long.startsWith(short)) return long;
  return short;
}

/** What is told of a program bundle: its id and the name that people know. */
export interface BundleName {
  readonly id: string;
  readonly name: string;
}

/** How long the exact memory of a process is good for: the kernel has to look at each page. */
const EXACT_MS = 10_000;

export interface Around {
  readonly at: number;
  /** When the system started. */
  readonly started: number;
  /** Those that keep the computer awake. */
  readonly awake: ReadonlySet<number>;
}

export class Processes {
  private readonly people: People;
  private readonly gpu: GpuClients;
  private readonly exact = new Map<
    number,
    { readonly at: number; readonly bytes: number | null }
  >();
  private readonly bundles = new Map<string, BundleName | null>();
  /** What each did with the graphics until the last reading. */
  private used = new Map<number, GpuUse>();

  constructor(
    private readonly roots: Roots,
    private readonly me: number,
  ) {
    this.people = new People(roots);
    this.gpu = new GpuClients(roots);
  }

  read(around: Around): {
    readonly processes: readonly ProcessStat[];
    /** How long each card worked for all of them since the last reading. */
    readonly graphics: GpuUse;
  } {
    const processes: ProcessStat[] = [];
    const used = new Map<number, GpuUse>();
    const frozen = new Map<string, boolean>();
    for (const name of namesIn(this.roots.proc) ?? []) {
      if (!/^\d+$/.test(name)) continue;
      const process = this.one(Number(name), around, used, frozen);
      if (process) processes.push(process);
    }
    const graphics = new Map<string, number>();
    for (const [pid, use] of used) {
      const before = this.used.get(pid);
      if (!before) continue;
      for (const [card, ms] of use)
        graphics.set(card, (graphics.get(card) ?? 0) + Math.max(0, ms - (before.get(card) ?? ms)));
    }
    this.used = used;
    const pids = new Set(processes.map(({ pid }) => pid));
    this.gpu.keep(pids);
    for (const pid of this.exact.keys()) if (!pids.has(pid)) this.exact.delete(pid);
    return { processes, graphics };
  }

  private one(
    pid: number,
    { at, started, awake }: Around,
    used: Map<number, GpuUse>,
    frozen: Map<string, boolean>,
  ): ProcessStat | null {
    const folder = `${this.roots.proc}/${pid}`;
    const line = textOf(`${folder}/stat`);
    const status = textOf(`${folder}/status`);
    if (line === null || status === null) return null;
    const stat = statOf(line);
    const fields = fieldsOf(status);
    const bytes = (name: string): number => bytesIn(fields, name);
    const uid = numberIn(fields, 'Uid');
    const words = (textOf(`${folder}/cmdline`) ?? '').split('\0').filter((word) => word !== '');
    const path = linkOf(`${folder}/exe`);
    const cgroup = /^0::(.*)$/m.exec(textOf(`${folder}/cgroup`) ?? '')?.[1] ?? '';
    const bundle = this.bundleOf(words);
    const app = bundle?.id ?? unitApp(cgroup);
    const descriptors = namesIn(`${folder}/fd`);
    const io = textOf(`${folder}/io`);
    const moved = io === null ? null : fieldsOf(io);
    const count = (name: string): number | null => (moved ? numberIn(moved, name) : null);
    const use = this.gpu.of(pid, descriptors, at);
    if (use) used.set(pid, use);
    const { wakeups, switches } = this.switchesOf(folder);
    const swap = bytes('VmSwap');
    return {
      pid,
      parent: stat.parent,
      name: bundle?.name ?? nameOf(stat.name, words, path),
      ...(app === undefined ? {} : { app }),
      user: this.people.nameOf(uid),
      own: uid === this.me,
      command: words.join(' '),
      path: path?.replace(/ \(deleted\)$/, '') ?? null,
      kind: this.kindOf(cgroup, path, stat.parent, pid),
      state: stat.state,
      responding: true,
      windowed: bundle !== null || app !== undefined,
      keepsAwake: awake.has(pid),
      throttled: this.frozenIn(cgroup, frozen),
      started: started + stat.startedMs,
      threads: stat.threads,
      nice: stat.nice,
      cpuMs: stat.cpuMs,
      gpuMs: use ? [...use.values()].reduce((all, ms) => all + ms, 0) : null,
      wakeups,
      switches,
      minorFaults: stat.minorFaults,
      majorFaults: stat.majorFaults,
      memory: this.exactOf(pid, folder, uid, at) ?? bytes('RssAnon') + bytes('RssShmem') + swap,
      resident: bytes('VmRSS'),
      virtual: bytes('VmSize'),
      shared: bytes('RssFile') + bytes('RssShmem'),
      swap,
      descriptors: descriptors?.length ?? null,
      readBytes: count('read_bytes'),
      writtenBytes: count('write_bytes'),
      readOps: count('syscr'),
      writeOps: count('syscw'),
      sentBytes: null,
      receivedBytes: null,
      sentPackets: null,
      receivedPackets: null,
    };
  }

  /** Each thread counts for itself. One that waits by its own will is woken once after that. */
  private switchesOf(folder: string): {
    readonly wakeups: number | null;
    readonly switches: number | null;
  } {
    let [own, other, seen] = [0, 0, false];
    for (const task of namesIn(`${folder}/task`) ?? []) {
      const text = textOf(`${folder}/task/${task}/status`);
      if (text === null) continue;
      seen = true;
      own += Number(/^voluntary_ctxt_switches:\s*(\d+)/m.exec(text)?.[1] ?? 0);
      other += Number(/^nonvoluntary_ctxt_switches:\s*(\d+)/m.exec(text)?.[1] ?? 0);
    }
    return seen ? { wakeups: own, switches: own + other } : { wakeups: null, switches: null };
  }

  /** Its part of what it shares is told only of the processes of this person. */
  private exactOf(pid: number, folder: string, uid: number, at: number): number | null {
    if (uid !== this.me && this.me !== 0) return null;
    const known = this.exact.get(pid);
    if (known && at - known.at < EXACT_MS) return known.bytes;
    const text = textOf(`${folder}/smaps_rollup`);
    const fields = text === null ? null : fieldsOf(text);
    const bytes = fields?.has('Pss') ? bytesIn(fields, 'Pss') + bytesIn(fields, 'SwapPss') : null;
    this.exact.set(pid, { at, bytes });
    return bytes;
  }

  private bundleOf(words: readonly string[]): BundleName | null {
    const folder = bundleIn(words);
    if (folder === undefined) return null;
    const known = this.bundles.get(folder);
    if (known !== undefined) return known;
    const text = textOf(`${folder}/Contents/Resources/Yuzu.toml`) ?? '';
    const value = (key: string): string | undefined =>
      new RegExp(`^${key}\\s*=\\s*"([^"]+)"`, 'm').exec(text)?.[1];
    const id = value('id');
    const found = id === undefined ? null : { id, name: value('name') ?? id };
    this.bundles.set(folder, found);
    return found;
  }

  private kindOf(cgroup: string, path: string | null, parent: number, pid: number): string {
    // All that the kernel runs itself comes from its second process.
    if (pid === 2 || parent === 2) return 'Kernel';
    if (/\/app-flatpak-/.test(cgroup)) return 'Flatpak';
    if (/\/snap\./.test(cgroup)) return 'Snap';
    return (path === null ? null : machineOf(path)) ?? '';
  }

  private frozenIn(cgroup: string, known: Map<string, boolean>): boolean {
    if (cgroup === '' || cgroup === '/') return false;
    let frozen = known.get(cgroup);
    if (frozen === undefined) {
      frozen = /^frozen 1$/m.test(
        textOf(`${this.roots.sys}/fs/cgroup${cgroup}/cgroup.events`) ?? '',
      );
      known.set(cgroup, frozen);
    }
    return frozen;
  }
}

/** Those that asked the system not to sleep. */
export function readAwake({ run }: Roots): ReadonlySet<number> {
  const folder = `${run}/systemd/inhibit`;
  const found = new Set<number>();
  for (const name of namesIn(folder) ?? []) {
    if (!/^\d+$/.test(name)) continue;
    const text = textOf(`${folder}/${name}`) ?? '';
    const value = (key: string): string => new RegExp(`^${key}=(.*)$`, 'm').exec(text)?.[1] ?? '';
    const pid = Number(value('PID'));
    if (value('MODE') === 'block' && /\b(idle|sleep)\b/.test(value('WHAT')) && pid > 0)
      found.add(pid);
  }
  return found;
}
