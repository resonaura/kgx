/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { readdir, readFile, readlink } from 'node:fs/promises';
import { basename, join } from 'node:path';

export interface V4l2ProcessHit {
  readonly pid: number;
  readonly comm: string;
  readonly device: string;
  /** What the camera calls itself. */
  readonly name?: string;
}

/**
 * Fallback `/dev/video*` procfs scanner: detects unsandboxed/legacy V4L2 processes
 * opening camera device nodes directly so the green indicator can never be bypassed.
 */
export function scanProcV4l2Openers(procRoot = '/proc'): readonly V4l2ProcessHit[] {
  const hits: V4l2ProcessHit[] = [];
  let pids: string[];
  try {
    pids = readdirSync(procRoot).filter((entry) => /^\d+$/.test(entry));
  } catch {
    return hits;
  }

  for (const pidStr of pids) {
    const pid = Number(pidStr);
    if (pid === process.pid) continue;
    const fdDir = join(procRoot, pidStr, 'fd');
    let fds: string[];
    try {
      fds = readdirSync(fdDir);
    } catch {
      continue;
    }
    const devices = new Set<string>();
    for (const fd of fds) {
      try {
        const target = readlinkSync(join(fdDir, fd));
        if (/^\/dev\/video\d+$/.test(target)) {
          devices.add(target);
        }
      } catch {
        // Race with closed fd or permission denied.
      }
    }
    if (devices.size === 0) continue;
    let comm = `pid-${pid}`;
    try {
      comm = readFileSync(join(procRoot, pidStr, 'comm'), 'utf8').trim() || comm;
    } catch {
      // Fallback to pid string.
    }
    // Skip PipeWire / WirePlumber daemons themselves (they hold `/dev/video*` on behalf of clients).
    if (/^(pipewire|wireplumber|yuzu-camfx)$/i.test(comm)) continue;
    for (const device of devices) {
      hits.push({ pid, comm, device });
    }
  }
  return hits;
}

/** Async non-blocking `/dev/video*` procfs scanner for the periodic background timer. */
export async function scanProcV4l2OpenersAsync(
  procRoot = '/proc',
  devRoot = '/dev',
): Promise<readonly V4l2ProcessHit[]> {
  try {
    const devs = await readdir(devRoot);
    if (!devs.some((entry) => /^video\d+$/.test(entry))) return [];
  } catch {
    return [];
  }

  let pids: string[];
  try {
    pids = (await readdir(procRoot)).filter((entry) => /^\d+$/.test(entry));
  } catch {
    return [];
  }

  const hits: V4l2ProcessHit[] = [];
  const selfPid = process.pid;
  for (const pidStr of pids) {
    const pid = Number(pidStr);
    if (pid === selfPid) continue;
    const fdDir = join(procRoot, pidStr, 'fd');
    let fds: string[];
    try {
      fds = await readdir(fdDir);
    } catch {
      continue;
    }
    const devices = new Set<string>();
    for (const fd of fds) {
      try {
        const target = await readlink(join(fdDir, fd));
        if (/^\/dev\/video\d+$/.test(target)) devices.add(target);
      } catch {
        // Race with closed fd or permission denied.
      }
    }
    if (devices.size === 0) continue;
    let comm = `pid-${pid}`;
    try {
      comm = (await readFile(join(procRoot, pidStr, 'comm'), 'utf8')).trim() || comm;
    } catch {
      // Fallback to pid string.
    }
    if (/^(pipewire|wireplumber|yuzu-camfx)$/i.test(comm)) continue;
    for (const device of devices) hits.push({ pid, comm, device });
  }
  return hits;
}

/** How often a device is open, by the counters of the drivers. Null where one does not count. */
async function openings(names: readonly string[], sysRoot: string): Promise<number | null> {
  const counts = await Promise.all(
    names.map((name) =>
      readFile(join(sysRoot, name, 'device/driver/module/refcnt'), 'utf8').then(Number, () => NaN),
    ),
  );
  const all = counts.reduce((sum, one) => sum + one, 0);
  return Number.isFinite(all) ? all : null;
}

/** The look through all processes is made anew after this many that were spared. */
const SPARED = 12;

/**
 * Looks for the processes that hold a camera, again and again. To ask each process for all of its
 * files costs much, so it is done only when the drivers count another number of openings.
 */
export class CameraHolders {
  private last: { readonly count: number; readonly hits: readonly V4l2ProcessHit[] } | null = null;
  private spared = 0;

  constructor(
    private readonly procRoot = '/proc',
    private readonly devRoot = '/dev',
    private readonly sysRoot = '/sys/class/video4linux',
  ) {}

  async look(): Promise<readonly V4l2ProcessHit[]> {
    const { procRoot, devRoot, sysRoot } = this;
    const devices = await readdir(devRoot).then(
      (all) => all.filter((entry) => /^video\d+$/.test(entry)),
      () => [],
    );
    if (devices.length === 0) return [];
    const count = await openings(devices, sysRoot);
    if (count === 0) return [];
    this.spared += 1;
    if (count !== null && this.last?.count === count && this.spared < SPARED) return this.last.hits;
    this.spared = 0;
    const found = await scanProcV4l2OpenersAsync(procRoot, devRoot);
    const hits = await Promise.all(
      found.map(async (hit) => {
        const said = await readFile(join(sysRoot, basename(hit.device), 'name'), 'utf8').catch(
          () => '',
        );
        // Many cameras say their name twice.
        const name = said.trim().split(': ')[0];
        return name ? { ...hit, name } : hit;
      }),
    );
    if (count !== null) this.last = { count, hits };
    return hits;
  }
}

/**
 * Stateful line parser for `pw-mon --no-colors` stdout.
 *
 * Returns `true` only when a chunk touches a `PipeWire:Interface:Node` or
 * `PipeWire:Interface:Link` (or removes a previously observed node/link id), ignoring transient
 * `PipeWire:Interface:Client` connect/disconnect chatter (such as our own `pw-dump` calls) that
 * would otherwise trigger an infinite self-feeding poll loop.
 */
export function createPwMonRelevanceFilter(): (chunk: string) => boolean {
  const watchedIds = new Set<number>();
  let remainder = '';
  let blockAction: 'added' | 'changed' | 'removed' | null = null;
  let blockId: number | null = null;
  let blockType = '';

  const flushBlock = (): boolean => {
    if (blockAction === null) return false;
    const isNodeOrLink =
      blockType === 'PipeWire:Interface:Node' || blockType === 'PipeWire:Interface:Link';
    let relevant = false;
    if (isNodeOrLink) {
      relevant = true;
      if (blockId !== null) {
        if (blockAction === 'removed') watchedIds.delete(blockId);
        else watchedIds.add(blockId);
      }
    } else if (blockType === '' && blockId !== null) {
      // `pw-mon` omits `type:` on `changed:` and `removed:` blocks for existing nodes/links
      // (including the critical `state: "suspended" -> "running"` transition for mic/camera streams!).
      if (blockAction === 'removed') {
        if (watchedIds.delete(blockId)) relevant = true;
      } else if (blockAction === 'changed' && watchedIds.has(blockId)) {
        relevant = true;
      }
    }
    blockAction = null;
    blockId = null;
    blockType = '';
    return relevant;
  };

  return (chunk: string): boolean => {
    const text = remainder + chunk;
    const lines = text.split(/\r?\n/);
    remainder = lines.pop() ?? '';
    let relevant = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed === 'added:' || trimmed === 'changed:' || trimmed === 'removed:') {
        if (flushBlock()) relevant = true;
        blockAction = trimmed.slice(0, -1) as 'added' | 'changed' | 'removed';
        continue;
      }
      if (blockAction === null) continue;
      if (trimmed.startsWith('id:')) {
        const parsed = Number(trimmed.slice(3).trim());
        if (Number.isFinite(parsed)) blockId = parsed;
        continue;
      }
      if (trimmed.startsWith('state:')) {
        // Any PipeWire node state change (`suspended` <-> `running` <-> `idle`) affects active indicators.
        relevant = true;
        if (blockId !== null && blockAction !== 'removed') watchedIds.add(blockId);
        continue;
      }
      if (trimmed.startsWith('type:')) {
        const match = /PipeWire:Interface:[A-Za-z0-9_]+/.exec(trimmed);
        if (match) blockType = match[0];
        if (blockType === 'PipeWire:Interface:Node' || blockType === 'PipeWire:Interface:Link') {
          relevant = true;
          if (blockId !== null) {
            if (blockAction === 'removed') watchedIds.delete(blockId);
            else watchedIds.add(blockId);
          }
        }
      }
    }
    if (blockType === '' && blockId !== null) {
      if (blockAction === 'removed' && watchedIds.has(blockId)) {
        watchedIds.delete(blockId);
        relevant = true;
      } else if (blockAction === 'changed' && watchedIds.has(blockId)) {
        relevant = true;
      }
    }
    return relevant;
  };
}
