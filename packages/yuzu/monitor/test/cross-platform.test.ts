/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  parseDarwinMemory,
  parseDarwinNetwork,
  parseDarwinPower,
  parseDarwinPs,
  parsePsCpuTimeMs,
  readDarwinSystem,
} from '../src/read/darwin.js';
import { parseWindowsBatteryJson, parseWindowsProcessesJson } from '../src/read/win32.js';

describe('cross-platform system monitor (macOS + Windows)', () => {
  it('parses macOS ps, vm_stat, pmset, and netstat output accurately', () => {
    expect(parsePsCpuTimeMs('01:23.45')).toBe(83_450);
    expect(parsePsCpuTimeMs('1-02:00:10')).toBe((26 * 3600 + 10) * 1000);

    const procs = parseDarwinPs(
      [
        '    1     0     0 root             12112 488725104 Ss   02:10.50 /sbin/launchd',
        ' 4242     1   501 resonaura       142000 500000000 S    00:05.20 /Applications/Safari.app/Contents/MacOS/Safari --flag',
      ].join('\n'),
      501,
      1_700_000_000_000,
      'arm64',
    );
    expect(procs).toHaveLength(2);
    expect(procs[0]?.own).toBe(false);
    expect(procs[0]?.name).toBe('launchd');
    expect(procs[1]?.own).toBe(true);
    expect(procs[1]?.windowed).toBe(true);
    expect(procs[1]?.resident).toBe(142_000 * 1024);
    expect(procs[1]?.cpuMs).toBe(5_200);

    const mem = parseDarwinMemory(
      16 * 1024 ** 3,
      [
        'Mach Virtual Memory Statistics: (page size of 16384 bytes)',
        'Pages free: 4000.',
        'Pages active: 100000.',
        'Pages inactive: 80000.',
        'Pages wired down: 120000.',
        'Pages occupied by compressor: 30000.',
        'File-backed pages: 40000.',
      ].join('\n'),
      'total = 4096.00M  used = 1024.00M  free = 3072.00M  (encrypted)',
    );
    expect(mem.total).toBe(16 * 1024 ** 3);
    expect(mem.wired).toBe(120_000 * 16384);
    expect(mem.compressed).toBe(30_000 * 16384);
    expect(mem.swapUsed).toBe(1024 * 1024 * 1024);

    const power = parseDarwinPower(
      "Now drawing from 'AC Power'\n -InternalBattery-0 (id=123)\t68%; charging; 0:45 remaining present: true\n",
    );
    expect(power).toEqual({
      source: 'ac',
      charge: 68,
      charging: true,
      minutes: 45,
      watts: null,
    });

    const net = parseDarwinNetwork(
      [
        'Name  Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll',
        'lo0   16384 <Link#1>                         10000     0    1000000    10000     0    1000000     0',
        'en0   1500  <Link#4>    aa:bb:cc:dd:ee:ff    1200     0     500000      900     0     250000     0',
      ].join('\n'),
    );
    expect(net).toEqual({ inCount: 1200, inBytes: 500_000, outCount: 900, outBytes: 250_000 });
  });

  it('parses Windows Win32_Process and Win32_Battery JSON payloads cleanly', () => {
    const procs = parseWindowsProcessesJson(
      JSON.stringify([
        {
          ProcessId: 888,
          ParentProcessId: 4,
          Name: 'explorer.exe',
          ExecutablePath: 'C:\\Windows\\explorer.exe',
          CommandLine: 'C:\\Windows\\explorer.exe',
          WorkingSetSize: 95_000_000,
          VirtualSize: 400_000_000,
          ThreadCount: 42,
          KernelModeTime: 20_000_000,
          UserModeTime: 30_000_000,
        },
      ]),
      'Alice',
      1_700_000_000_000,
      'x64',
    );
    expect(procs).toHaveLength(1);
    expect(procs[0]?.name).toBe('explorer.exe');
    expect(procs[0]?.cpuMs).toBe(5_000);
    expect(procs[0]?.threads).toBe(42);

    const batt = parseWindowsBatteryJson(
      JSON.stringify({ EstimatedChargeRemaining: 84, BatteryStatus: 6, EstimatedRunTime: 90 }),
    );
    expect(batt).toEqual({ source: 'ac', charge: 84, charging: true, minutes: 90, watts: null });
  });

  if (process.platform === 'darwin') {
    it('reads live macOS system processes, cores, memory, and power on this machine', async () => {
      const reading = await readDarwinSystem();
      expect(reading.cores.length).toBeGreaterThan(0);
      expect(reading.memory.total).toBeGreaterThan(0);
      expect(reading.processes.length).toBeGreaterThan(5);
      expect(reading.processes.some((p) => p.pid === process.pid)).toBe(true);
    });
  }
});
