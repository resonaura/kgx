/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { access, constants, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { setPriority } from 'node:os';
import { join } from 'node:path';
import type { ClientWindowState } from '@kgx/spaces';
import type { Env } from '@kgx/yuzu-registry/node';

/** How much of a busy processor a program gets beside the others. It says nothing while it is free. */
const WEIGHTS = {
  /** The person works with it now. */
  front: 1000,
  seen: 200,
  /** It has something to do and no window. */
  waiting: 100,
  /** All its windows are put away. */
  away: 30,
} as const;
export type Turn = keyof typeof WEIGHTS;
/** The same for the schedulers that look at the threads and not at the groups (`sched_ext`). */
const NICE: Readonly<Record<Turn, number>> = { front: -3, seen: 0, waiting: 0, away: 10 };

/** Whether a thread that was put back may be brought forward again. The limit is 20 less a nice. */
export function mayRise(limits: string): boolean {
  const said = /^Max nice priority\s+(\d+|unlimited)/m.exec(limits)?.[1];
  return said === 'unlimited' || Number(said ?? 0) >= 20 - NICE.front;
}

const GROUPS = '/sys/fs/cgroup';
/** The group of a program is there a moment after its process. */
const SOON_MS = 400;
const TRIES = 5;
const MARK = 'app-yuzuos-';

/** The name of a unit takes few signs, and a dash parts it: the others are written as codes. */
const unitName = (id: string): string =>
  [...Buffer.from(id)]
    .map((code) => {
      const sign = String.fromCharCode(code);
      return /[\w.:]/.test(sign) ? sign : `\\x${code.toString(16).padStart(2, '0')}`;
    })
    .join('')
    .slice(0, 160);

/** The program that the shell started in the control group, by what `/proc/<pid>/cgroup` says. */
export function programIn(said: string): string | undefined {
  const name = /\/app-yuzuos-([^/-]+)-\d+\.scope(?:\/|$)/m.exec(said)?.[1];
  if (name === undefined) return undefined;
  const codes = [...name.matchAll(/\\x([0-9a-f]{2})|[^]/g)].map(([sign, code]) =>
    code === undefined ? sign.charCodeAt(0) : Number.parseInt(code, 16),
  );
  return Buffer.from(codes).toString();
}

/** The turn of a program by its windows. */
export function turnOf(windows: readonly ClientWindowState[]): Turn {
  if (windows.length === 0) return 'waiting';
  if (windows.some(({ focused, minimized }) => focused && !minimized)) return 'front';
  return windows.every(({ minimized }) => minimized) ? 'away' : 'seen';
}

/** The control group of a program that has one of its own, by what `/proc/<pid>/cgroup` says. */
export function groupIn(said: string): string | undefined {
  const path = /^0::(\/.*)$/m.exec(said)?.[1];
  return path?.split('/').some((part) => part.startsWith(MARK)) ? path : undefined;
}

export interface TurnsOptions {
  readonly env: Env;
  readonly report: (message: string) => void;
  /** For a test. */
  readonly groups?: string;
  readonly proc?: string;
  readonly runner?: string;
}

/**
 * Each program runs in a control group of its own, so the many threads of one do not crowd out
 * another, and the one in front is served before those that are put away.
 */
export class Turns {
  private readonly told = new Map<number, Turn>();
  private readonly can: boolean;
  private readonly groups: string;
  private readonly proc: string;
  private readonly runner: string;
  private count = 0;
  private rises: Promise<boolean> | undefined;

  constructor(private readonly options: TurnsOptions) {
    const { env, groups = GROUPS, proc = '/proc', runner = '/usr/bin/systemd-run' } = options;
    this.groups = groups;
    this.proc = proc;
    this.runner = runner;
    const run = env.XDG_RUNTIME_DIR;
    this.can = run !== undefined && existsSync(join(run, 'systemd/private')) && existsSync(runner);
  }

  /** The command that starts the program in a group of its own, as the same process. */
  command(id: string, words: readonly string[]): readonly string[] {
    if (!this.can) return words;
    this.count += 1;
    const unit = `${MARK}${unitName(id)}-${process.pid}${String(this.count).padStart(4, '0')}.scope`;
    const how = ['--user', '--scope', '--quiet', '--collect', '--nice=0', '--slice=app.slice'];
    return [
      this.runner,
      ...how,
      `--unit=${unit}`,
      '-p',
      `CPUWeight=${WEIGHTS.front}`,
      '--',
      ...words,
    ];
  }

  /** What is told once is not told again. */
  give(pid: number | undefined, turn: Turn): void {
    if (!this.can || pid === undefined || this.told.get(pid) === turn) return;
    this.told.set(pid, turn);
    this.tell(pid, turn, TRIES);
  }

  private tell(pid: number, turn: Turn, again: number): void {
    this.write(pid, turn, again).catch((error: unknown) => {
      // It has ended meanwhile, and its group with it.
      if (existsSync(join(this.proc, String(pid)))) this.options.report(`Turns: ${String(error)}`);
    });
  }

  forget(pid: number | undefined): void {
    if (pid !== undefined) this.told.delete(pid);
  }

  private async write(pid: number, turn: Turn, again: number): Promise<void> {
    const group = groupIn(await readFile(join(this.proc, String(pid), 'cgroup'), 'utf8'));
    if (group === undefined) {
      // The program has not begun yet. One that never gets a group is left alone.
      if (again === 0) return;
      setTimeout(() => {
        const wanted = this.told.get(pid);
        if (wanted !== undefined) this.tell(pid, wanted, again - 1);
      }, SOON_MS).unref();
      return;
    }
    const file = join(this.groups, group, 'cpu.weight');
    await access(file, constants.W_OK);
    // The turn may have changed while the files were read.
    if (this.told.get(pid) !== turn) return;
    await writeFile(file, String(WEIGHTS[turn]));
    this.rises ??= readFile(join(this.proc, 'self/limits'), 'utf8').then(mayRise);
    if (await this.rises) await this.renice(join(this.groups, group), NICE[turn]);
  }

  private async renice(group: string, nice: number): Promise<void> {
    const threads = await readFile(join(group, 'cgroup.threads'), 'utf8');
    for (const thread of threads.split('\n').filter(Boolean)) {
      try {
        setPriority(Number(thread), nice);
      } catch (error) {
        // A thread that has ended since the list was made is no trouble.
        if (existsSync(join(this.proc, thread))) this.options.report(`Turns: ${String(error)}`);
      }
    }
  }
}
