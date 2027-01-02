/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { arch, cpus, freemem, totalmem } from 'node:os';
import { basename } from 'node:path';
import { promisify } from 'node:util';
import type {
  CpuTimes,
  MemoryStat,
  OpenThings,
  PowerStat,
  ProcessStat,
  ProcessState,
  Reading,
  SocketStat,
  Traffic,
} from '@kgx/desktop/programs';

const execFileAsync = promisify(execFile);

const MAC_STATES: Readonly<Record<string, ProcessState>> = {
  R: 'running',
  S: 'sleeping',
  I: 'idle',
  U: 'waiting',
  T: 'stopped',
  Z: 'zombie',
};

/** Parses `ps` cumulative CPU time (`MM:SS.cc`, `HH:MM:SS`, `D-HH:MM:SS`) into milliseconds. */
export function parsePsCpuTimeMs(raw: string): number {
  const trimmed = raw.trim();
  let days = 0;
  let rest = trimmed;
  const dash = trimmed.indexOf('-');
  if (dash > 0) {
    days = Number.parseInt(trimmed.slice(0, dash), 10) || 0;
    rest = trimmed.slice(dash + 1);
  }
  const parts = rest.split(':');
  if (parts.length === 2) {
    const mins = Number.parseInt(parts[0] ?? '0', 10) || 0;
    const secs = Number.parseFloat(parts[1] ?? '0') || 0;
    return Math.round(((days * 24 * 60 + mins) * 60 + secs) * 1000);
  }
  if (parts.length === 3) {
    const hrs = Number.parseInt(parts[0] ?? '0', 10) || 0;
    const mins = Number.parseInt(parts[1] ?? '0', 10) || 0;
    const secs = Number.parseFloat(parts[2] ?? '0') || 0;
    return Math.round((((days * 24 + hrs) * 60 + mins) * 60 + secs) * 1000);
  }
  return 0;
}

/** Parses `ps -axo pid=,ppid=,uid=,user=,rss=,vsz=,state=,time=,command=` output on macOS. */
export function parseDarwinPs(
  stdout: string,
  meUid: number,
  nowMs: number,
  machineKind = arch(),
): readonly ProcessStat[] {
  const out: ProcessStat[] = [];
  for (const rawLine of stdout.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = /^(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(.+)$/.exec(
      line,
    );
    if (!match) continue;
    const pid = Number.parseInt(match[1]!, 10);
    const parent = Number.parseInt(match[2]!, 10);
    const uid = Number.parseInt(match[3]!, 10);
    const user = match[4]!;
    const rssBytes = (Number.parseInt(match[5]!, 10) || 0) * 1024;
    const vszBytes = (Number.parseInt(match[6]!, 10) || 0) * 1024;
    const rawState = match[7]!;
    const cpuMs = parsePsCpuTimeMs(match[8]!);
    const command = match[9]!.trim();
    const firstToken = command.split(/\s+/)[0] ?? command;
    const name = basename(firstToken) || command;
    const state = MAC_STATES[rawState[0] ?? 'S'] ?? 'sleeping';
    const windowed = /\.app\/Contents\/MacOS\//.test(command);
    out.push({
      pid,
      parent,
      name,
      user,
      own: uid === meUid,
      command,
      path: firstToken.startsWith('/') ? firstToken : null,
      kind: machineKind,
      state,
      responding: state !== 'stopped' && state !== 'zombie',
      windowed,
      keepsAwake: false,
      throttled: false,
      started: nowMs,
      threads: null,
      nice: null,
      cpuMs,
      gpuMs: null,
      wakeups: null,
      switches: null,
      minorFaults: null,
      majorFaults: null,
      memory: rssBytes,
      resident: rssBytes,
      virtual: vszBytes,
      shared: null,
      swap: null,
      descriptors: null,
      readBytes: null,
      writtenBytes: null,
      readOps: null,
      writeOps: null,
      sentBytes: null,
      receivedBytes: null,
      sentPackets: null,
      receivedPackets: null,
    });
  }
  return out;
}

function parseSizeUnits(text: string): number {
  const m = /([\d.]+)\s*([KMGTP])?/i.exec(text);
  if (!m) return 0;
  const val = Number.parseFloat(m[1]!) || 0;
  const unit = (m[2] ?? '').toUpperCase();
  const mult =
    unit === 'K'
      ? 1024
      : unit === 'M'
        ? 1024 ** 2
        : unit === 'G'
          ? 1024 ** 3
          : unit === 'T'
            ? 1024 ** 4
            : 1;
  return Math.round(val * mult);
}

/** Parses macOS `vm_stat`, `hw.memsize`, and `vm.swapusage` into `MemoryStat`. */
export function parseDarwinMemory(
  totalBytes: number,
  vmStatText: string,
  swapUsageText: string,
): MemoryStat {
  const pageSizeMatch = /page size of (\d+) bytes/i.exec(vmStatText);
  const pageSize = pageSizeMatch ? Number.parseInt(pageSizeMatch[1]!, 10) : 16384;
  const pages = (label: string): number => {
    const m = new RegExp(`^${label}:\\s+(\\d+)\\.?$`, 'im').exec(vmStatText);
    return m ? (Number.parseInt(m[1]!, 10) || 0) * pageSize : 0;
  };
  const wired = pages('Pages wired down');
  const active = pages('Pages active');
  const inactive = pages('Pages inactive');
  const speculative = pages('Pages speculative');
  const purgeable = pages('Pages purgeable');
  const compressed = pages('Pages occupied by compressor');
  const fileBacked = pages('File-backed pages');
  const free = pages('Pages free');
  const cached = fileBacked > 0 ? fileBacked + purgeable : inactive + speculative + purgeable;
  const app = Math.max(0, active - fileBacked);
  const used = Math.min(totalBytes, Math.max(0, wired + compressed + app));
  const swapMatch = /used\s*=\s*([\d.]+\s*[KMGTP]?)/i.exec(swapUsageText);
  const swapUsed = swapMatch ? parseSizeUnits(swapMatch[1]!) : 0;
  const availableRatio = totalBytes > 0 ? Math.min(1, (free + cached) / totalBytes) : 1;
  const pressure = Math.min(1, Math.max(0, (1 - availableRatio) ** 2.4));
  return {
    total: totalBytes,
    used,
    app,
    wired,
    compressed: compressed > 0 ? compressed : null,
    cached,
    swapUsed,
    pressure,
  };
}

/** Parses `pmset -g batt` output on macOS into `PowerStat`. */
export function parseDarwinPower(pmsetText: string): PowerStat {
  const source: 'ac' | 'battery' | null = /AC Power/i.test(pmsetText)
    ? 'ac'
    : /Battery Power/i.test(pmsetText)
      ? 'battery'
      : null;
  const pctMatch = /(\d+)%/.exec(pmsetText);
  const charge = pctMatch ? Math.min(100, Math.max(0, Number.parseInt(pctMatch[1]!, 10))) : null;
  const charging = /;\s*charging\b/i.test(pmsetText);
  const remMatch = /(\d+):(\d+)\s+remaining/i.exec(pmsetText);
  const minutes = remMatch
    ? Number.parseInt(remMatch[1]!, 10) * 60 + Number.parseInt(remMatch[2]!, 10)
    : null;
  return { source, charge, charging, minutes, watts: null };
}

/** Parses macOS `netstat -ibn` non-loopback `en*` interface totals. */
export function parseDarwinNetwork(netstatText: string): Traffic {
  let inBytes = 0;
  let outBytes = 0;
  let inCount = 0;
  let outCount = 0;
  let matched = false;
  for (const rawLine of netstatText.split('\n').slice(1)) {
    const cols = rawLine.trim().split(/\s+/);
    const iface = cols[0] ?? '';
    const net = cols[2] ?? '';
    if (!iface.startsWith('en') || !net.startsWith('<Link#')) continue;
    // Columns with Link address: Name Mtu Network Address Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll
    // Without MAC address, Address column may be omitted; index from the tail cleanly.
    const nums = cols.slice(3).filter((c) => /^\d+$/.test(c));
    if (nums.length < 6) continue;
    inCount += Number(nums[0]) || 0;
    inBytes += Number(nums[2]) || 0;
    outCount += Number(nums[3]) || 0;
    outBytes += Number(nums[5]) || 0;
    matched = true;
  }
  return matched
    ? { inBytes, outBytes, inCount, outCount }
    : { inBytes: null, outBytes: null, inCount: null, outCount: null };
}

function readOsCores(): readonly CpuTimes[] {
  return cpus().map(({ times }) => ({
    user: times.user + times.nice,
    system: times.sys + times.irq,
    idle: times.idle,
  }));
}

async function safeExec(cmd: string, args: readonly string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync(cmd, [...args], {
      timeout: 3000,
      maxBuffer: 8 * 1024 * 1024,
      encoding: 'utf8',
    });
    return stdout;
  } catch {
    return '';
  }
}

export async function readDarwinSystem(
  at = Date.now(),
  meUid = process.getuid?.() ?? 0,
): Promise<Reading> {
  const [psOut, vmOut, swapOut, battOut, netOut] = await Promise.all([
    safeExec('ps', ['-axo', 'pid=,ppid=,uid=,user=,rss=,vsz=,state=,time=,command=']),
    safeExec('vm_stat', []),
    safeExec('sysctl', ['-n', 'vm.swapusage']),
    safeExec('pmset', ['-g', 'batt']),
    safeExec('netstat', ['-ibn']),
  ]);
  const total = totalmem();
  const memory: MemoryStat = vmOut
    ? parseDarwinMemory(total, vmOut, swapOut)
    : {
        total,
        used: total - freemem(),
        app: null,
        wired: null,
        compressed: null,
        cached: null,
        swapUsed: 0,
        pressure: total > 0 ? Math.min(1, ((total - freemem()) / total) ** 3) : 0,
      };
  return {
    at,
    cores: readOsCores(),
    memory,
    gpus: [],
    disk: { inBytes: null, outBytes: null, inCount: null, outCount: null },
    network: parseDarwinNetwork(netOut),
    power: parseDarwinPower(battOut),
    processes: parseDarwinPs(psOut, meUid, at),
  };
}

export async function readDarwinOpen(pid: number): Promise<OpenThings> {
  const out = await safeExec('lsof', ['-nP', '-p', String(pid), '-Fnpt']);
  if (!out) return { files: [], libraries: [], sockets: [], denied: true };
  const files = new Set<string>();
  const libraries = new Set<string>();
  const sockets: SocketStat[] = [];
  let kind = '';
  for (const line of out.split('\n')) {
    if (line.startsWith('t')) kind = line.slice(1);
    else if (line.startsWith('n')) {
      const name = line.slice(1);
      if (kind === 'IPv4' || kind === 'IPv6') {
        const [local = name, remote = null] = name.split('->');
        sockets.push({
          protocol: 'tcp',
          local,
          remote,
          state: remote ? 'established' : 'listening',
        });
      } else if (kind === 'unix') {
        sockets.push({ protocol: 'unix', local: name, remote: null, state: null });
      } else if (name.endsWith('.dylib') || name.includes('.framework/')) {
        libraries.add(name);
      } else if (name.startsWith('/')) {
        files.add(name);
      }
    }
  }
  return {
    files: [...files].toSorted(),
    libraries: [...libraries].toSorted(),
    sockets,
    denied: false,
  };
}

export async function readDarwinSample(pid: number): Promise<string> {
  const out = await safeExec('ps', ['-M', '-p', String(pid), '-o', 'pid,state,pcpu,time,comm']);
  if (!out.trim()) throw new Error(`Process ${pid} is unavailable.`);
  return out.trim();
}
