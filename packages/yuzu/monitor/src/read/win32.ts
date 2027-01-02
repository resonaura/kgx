/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { arch, cpus, freemem, totalmem, userInfo } from 'node:os';
import { promisify } from 'node:util';
import type {
  CpuTimes,
  MemoryStat,
  OpenThings,
  PowerStat,
  ProcessStat,
  Reading,
} from '@kgx/desktop/programs';

const execFileAsync = promisify(execFile);

interface WinProcessRow {
  readonly ProcessId?: number;
  readonly ParentProcessId?: number;
  readonly Name?: string;
  readonly ExecutablePath?: string | null;
  readonly CommandLine?: string | null;
  readonly WorkingSetSize?: number;
  readonly VirtualSize?: number;
  readonly ThreadCount?: number;
  readonly KernelModeTime?: number;
  readonly UserModeTime?: number;
}

/** Parses PowerShell `Get-CimInstance Win32_Process | ConvertTo-Json` into `ProcessStat[]`. */
export function parseWindowsProcessesJson(
  stdout: string,
  meUser: string,
  nowMs: number,
  machineKind = arch(),
): readonly ProcessStat[] {
  const trimmed = stdout.trim();
  if (!trimmed) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return [];
  }
  const rows: readonly WinProcessRow[] = Array.isArray(parsed)
    ? (parsed as WinProcessRow[])
    : [parsed as WinProcessRow];
  return rows
    .filter((row) => typeof row.ProcessId === 'number')
    .map((row) => {
      const pid = row.ProcessId!;
      const name = row.Name?.trim() || `pid-${pid}`;
      const resident = typeof row.WorkingSetSize === 'number' ? row.WorkingSetSize : null;
      const virtual = typeof row.VirtualSize === 'number' ? row.VirtualSize : null;
      // Win32_Process KernelModeTime / UserModeTime are in 100-nanosecond intervals.
      const cpuTicks = (row.KernelModeTime ?? 0) + (row.UserModeTime ?? 0);
      const cpuMs = cpuTicks > 0 ? Math.round(cpuTicks / 10_000) : 0;
      return {
        pid,
        parent: row.ParentProcessId ?? 0,
        name,
        user: meUser,
        own: true,
        command: row.CommandLine?.trim() || row.ExecutablePath?.trim() || name,
        path: row.ExecutablePath ?? null,
        kind: machineKind,
        state: 'running' as const,
        responding: true,
        windowed: /\.exe$/i.test(name),
        keepsAwake: false,
        throttled: false,
        started: nowMs,
        threads: typeof row.ThreadCount === 'number' ? row.ThreadCount : null,
        nice: null,
        cpuMs,
        gpuMs: null,
        wakeups: null,
        switches: null,
        minorFaults: null,
        majorFaults: null,
        memory: resident,
        resident,
        virtual,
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
      };
    });
}

/** Parses PowerShell `Get-CimInstance Win32_Battery | ConvertTo-Json` into `PowerStat`. */
export function parseWindowsBatteryJson(stdout: string): PowerStat {
  const trimmed = stdout.trim();
  if (!trimmed) return { source: 'ac', charge: null, charging: false, minutes: null, watts: null };
  try {
    const raw = JSON.parse(trimmed) as
      | { EstimatedChargeRemaining?: number; BatteryStatus?: number; EstimatedRunTime?: number }
      | { EstimatedChargeRemaining?: number; BatteryStatus?: number; EstimatedRunTime?: number }[];
    const b = Array.isArray(raw) ? raw[0] : raw;
    if (!b) return { source: 'ac', charge: null, charging: false, minutes: null, watts: null };
    const status = b.BatteryStatus ?? 2;
    const plugged = status === 2 || status === 6 || status === 7 || status === 8 || status === 9;
    const charging = status === 6 || status === 7 || status === 8 || status === 9;
    const charge =
      typeof b.EstimatedChargeRemaining === 'number'
        ? Math.min(100, Math.max(0, b.EstimatedChargeRemaining))
        : null;
    const minutes =
      typeof b.EstimatedRunTime === 'number' && b.EstimatedRunTime < 10_000
        ? b.EstimatedRunTime
        : null;
    return { source: plugged ? 'ac' : 'battery', charge, charging, minutes, watts: null };
  } catch {
    return { source: 'ac', charge: null, charging: false, minutes: null, watts: null };
  }
}

function readOsCores(): readonly CpuTimes[] {
  return cpus().map(({ times }) => ({
    user: times.user + times.nice,
    system: times.sys + times.irq,
    idle: times.idle,
  }));
}

async function runPowerShell(script: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: 4000, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8', windowsHide: true },
    );
    return stdout;
  } catch {
    return '';
  }
}

export async function readWindowsSystem(at = Date.now()): Promise<Reading> {
  const meUser = userInfo().username;
  const [procOut, battOut] = await Promise.all([
    runPowerShell(
      'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,ExecutablePath,CommandLine,WorkingSetSize,VirtualSize,ThreadCount,KernelModeTime,UserModeTime | ConvertTo-Json -Compress',
    ),
    runPowerShell(
      'Get-CimInstance Win32_Battery | Select-Object EstimatedChargeRemaining,BatteryStatus,EstimatedRunTime | ConvertTo-Json -Compress',
    ),
  ]);
  const total = totalmem();
  const free = freemem();
  const used = Math.max(0, total - free);
  const memory: MemoryStat = {
    total,
    used,
    app: used,
    wired: null,
    compressed: null,
    cached: null,
    swapUsed: null,
    pressure: total > 0 ? Math.min(1, (used / total) ** 3) : 0,
  };
  return {
    at,
    cores: readOsCores(),
    memory,
    gpus: [],
    disk: { inBytes: null, outBytes: null, inCount: null, outCount: null },
    network: { inBytes: null, outBytes: null, inCount: null, outCount: null },
    power: parseWindowsBatteryJson(battOut),
    processes: parseWindowsProcessesJson(procOut, meUser, at),
  };
}

export async function readWindowsOpen(pid: number): Promise<OpenThings> {
  const out = await runPowerShell(
    `(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).Modules.FileName -join "\`n"`,
  );
  if (!out.trim()) return { files: [], libraries: [], sockets: [], denied: true };
  const libs = out
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return { files: [], libraries: [...new Set(libs)].toSorted(), sockets: [], denied: false };
}

export async function readWindowsSample(pid: number): Promise<string> {
  const out = await runPowerShell(
    `(Get-Process -Id ${pid} -ErrorAction Stop).Threads | Select-Object Id,ThreadState,TotalProcessorTime | Format-Table -AutoSize | Out-String`,
  );
  if (!out.trim()) throw new Error(`Process ${pid} is unavailable.`);
  return out.trim();
}
