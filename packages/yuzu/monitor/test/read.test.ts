/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminAnswer, endProcess } from '../src/end.js';
import { readGpus } from '../src/read/gpu.js';
import { machineIn } from '../src/read/image.js';
import { Collector } from '../src/read/index.js';
import { addressOf, readOpen } from '../src/read/open.js';
import { bundleIn, statOf, unitApp } from '../src/read/processes.js';
import { flowsOf, Sockets } from '../src/read/sockets.js';
import { pressureFrom } from '../src/read/system.js';

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'yuzu-monitor-'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const put = (path: string, text: string): void => {
  const file = join(folder, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const link = (path: string, to: string): void => {
  const file = join(folder, path);
  mkdirSync(dirname(file), { recursive: true });
  symlinkSync(to, file);
};
const roots = () => ({
  proc: join(folder, 'proc'),
  sys: join(folder, 'sys'),
  etc: join(folder, 'etc'),
  run: join(folder, 'run'),
});

function machine(): void {
  put('etc/passwd', 'root:x:0:0::/root:/bin/sh\nmina:x:1000:1000::/home/mina:/bin/sh\n');
  put(
    'proc/stat',
    'cpu  9 9 9 9\ncpu0 100 10 50 800 40 1 2 3 0 0\ncpu1 0 0 0 1000 0 0 0 0 0 0\nbtime 1700000000\n',
  );
  put(
    'proc/meminfo',
    'MemTotal: 1000 kB\nMemFree: 200 kB\nMemAvailable: 500 kB\nBuffers: 50 kB\nCached: 300 kB\nSwapTotal: 100 kB\nSwapFree: 60 kB\nAnonPages: 250 kB\nShmem: 30 kB\nSReclaimable: 20 kB\nSUnreclaim: 40 kB\nKernelStack: 5 kB\nPageTables: 5 kB\n',
  );
  put('proc/pressure/memory', 'some avg10=10.00 avg60=1.00 avg300=0.00 total=1\nfull avg10=0.00\n');
  put('sys/block/sda/size', '1');
  put('sys/block/dm-0/size', '1');
  put(
    'proc/diskstats',
    ' 8 0 sda 5 0 10 0 7 0 20 0 0 0 0\n 8 1 sda1 5 0 10 0 7 0 20 0 0 0 0\n 253 0 dm-0 5 0 10 0 7 0 20 0 0 0 0\n',
  );
  put(
    'proc/net/dev',
    'Inter-| Receive | Transmit\n face |bytes packets|bytes packets\n    lo: 9 9 0 0 0 0 0 0 9 9 0 0 0 0 0 0\n  eth0: 100 3 0 0 0 0 0 0 200 4 0 0 0 0 0 0\n  tun0: 50 1 0 0 0 0 0 0 60 1 0 0 0 0 0 0\n',
  );
  link('sys/class/net/eth0/device', '../../../devices/pci0');
  for (const [name, value] of Object.entries({
    type: 'Battery',
    status: 'Discharging',
    capacity: '50',
    energy_now: '20000000',
    energy_full: '40000000',
    power_now: '10000000',
  }))
    put(`sys/class/power_supply/BAT0/${name}`, `${value}\n`);
  put('run/systemd/inhibit/3', 'WHAT=sleep:idle\nMODE=block\nPID=42\n');
  put('run/systemd/inhibit/4', 'WHAT=sleep\nMODE=delay\nPID=43\n');
}

function program(pid: number, uid: number, gpuNs = 1_000_000): void {
  const at = `proc/${pid}`;
  put(`${at}/stat`, `${pid} (a (b) c) R 1 1 1 0 -1 0 11 0 3 0 150 50 0 0 20 5 4 0 1000 1 1 1`);
  put(
    `${at}/status`,
    `Name:\ta\nPPid:\t1\nThreads:\t4\nUid:\t${uid}\t${uid}\nVmSize:\t900 kB\nVmRSS:\t90 kB\nRssAnon:\t60 kB\nRssFile:\t20 kB\nRssShmem:\t10 kB\nVmSwap:\t4 kB\n`,
  );
  put(`${at}/cmdline`, 'bun\0/x/src/host/main.tsx\0/apps/My Notes.app\0--wait\0');
  put(`${at}/cgroup`, '0::/user.slice/app.slice/app-gnome-org.example.One-77.scope\n');
  put(`${at}/io`, 'rchar: 1\nsyscr: 5\nsyscw: 6\nread_bytes: 4096\nwrite_bytes: 8192\n');
  put(`${at}/smaps_rollup`, 'Rss: 90 kB\nPss: 70 kB\nSwapPss: 2 kB\n');
  for (const task of [pid, pid + 1])
    put(
      `${at}/task/${task}/status`,
      'voluntary_ctxt_switches:\t10\nnonvoluntary_ctxt_switches:\t3\n',
    );
  link(`${at}/fd/0`, '/dev/null');
  link(`${at}/fd/5`, '/dev/dri/renderD128');
  link(`${at}/fd/6`, '/dev/dri/renderD128');
  for (const name of [5, 6])
    put(
      `${at}/fdinfo/${name}`,
      `drm-driver:\ti915\ndrm-pdev:\t0000:00:02.0\ndrm-client-id:\t9\ndrm-engine-render:\t${gpuNs} ns\ndrm-engine-capacity-render:\t2\n`,
    );
}

describe('a system by its files', () => {
  it('is read as a whole', async () => {
    machine();
    program(42, 1000);
    const collector = new Collector({
      roots: roots(),
      me: 1000,
      sockets: new Sockets(async () => ''),
    });
    const reading = await collector.read(5000);
    expect(reading.cores).toEqual([
      { user: 1100, system: 560, idle: 8400 },
      { user: 0, system: 0, idle: 10_000 },
    ]);
    expect(reading.memory).toMatchObject({
      total: 1000 * 1024,
      cached: 340 * 1024,
      used: 460 * 1024,
      app: 280 * 1024,
      wired: 50 * 1024,
      swapUsed: 40 * 1024,
      compressed: null,
    });
    expect(reading.memory.pressure).toBeCloseTo(0.5, 2);
    expect(reading.disk).toEqual({ inBytes: 5120, outBytes: 10_240, inCount: 5, outCount: 7 });
    expect(reading.network).toEqual({ inBytes: 100, outBytes: 200, inCount: 3, outCount: 4 });
    expect(reading.power).toEqual({
      source: 'battery',
      charge: 50,
      charging: false,
      minutes: 120,
      watts: 10,
    });
    expect(reading.processes).toMatchObject([
      {
        pid: 42,
        parent: 1,
        name: 'a (b) c',
        app: 'org.example.One',
        user: 'mina',
        own: true,
        state: 'running',
        keepsAwake: true,
        started: 1_700_000_010_000,
        threads: 4,
        nice: 5,
        cpuMs: 2000,
        gpuMs: 1,
        wakeups: 20,
        switches: 26,
        memory: 72 * 1024,
        resident: 90 * 1024,
        shared: 30 * 1024,
        descriptors: 3,
        readBytes: 4096,
        writeOps: 6,
        sentBytes: 0,
      },
    ]);
  });

  it('tells less of the processes of somebody else', async () => {
    machine();
    program(43, 0);
    rmSync(join(folder, 'proc/43/io'));
    rmSync(join(folder, 'proc/43/fd'), { recursive: true });
    const sockets = new Sockets(async () => Promise.reject(new Error('no ss')));
    const collector = new Collector({ roots: roots(), me: 1000, sockets });
    const [process] = (await collector.read()).processes;
    expect(process).toMatchObject({
      own: false,
      user: 'root',
      memory: 74 * 1024,
      readBytes: null,
      descriptors: null,
      gpuMs: null,
      sentBytes: null,
    });
    expect(readOpen(collector.roots, 43).denied).toBe(true);
  });

  it('knows a bundle by its name, and how busy a card was by its clients', async () => {
    machine();
    put('sys/class/drm/card0/device/uevent', 'DRIVER=i915\nPCI_SLOT_NAME=0000:00:02.0\n');
    put('sys/class/drm/card0/device/vendor', '0x8086\n');
    put('sys/class/drm/card0-HDMI-A-1/status', 'connected');
    program(42, 1000);
    const collector = new Collector({
      roots: roots(),
      me: 1000,
      sockets: new Sockets(async () => ''),
    });
    expect((await collector.read(1000)).gpus).toMatchObject([{ busy: 0 }]);
    for (const name of [5, 6])
      put(
        `proc/42/fdinfo/${name}`,
        'drm-pdev: 0000:00:02.0\ndrm-client-id: 9\ndrm-engine-render: 501000000 ns\n',
      );
    expect((await collector.read(2000)).gpus).toEqual([
      {
        id: 'card0',
        name: 'Intel Graphics',
        kind: 'integrated',
        busy: 0.5,
        memoryUsed: null,
        memoryTotal: null,
      },
    ]);
    expect(readGpus({ ...roots(), sys: '/nowhere' }, new Map(), 0)).toEqual([]);
  });
});

describe('the words of the kernel', () => {
  it('are read where a name has any sign in it', () => {
    expect(statOf('7 (x) y) S 2 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 5')).toMatchObject({
      name: 'x) y',
      state: 'sleeping',
      parent: 2,
    });
  });

  it('give the program of a unit and of a bundle', () => {
    expect(unitApp('/user.slice/app-gnome-org.gnome.Ptyxis-12.scope')).toBe('org.gnome.Ptyxis');
    expect(unitApp('/app.slice/app-my\\x2dapp@1.service')).toBe('my-app');
    expect(unitApp('/system.slice/cups.service')).toBeUndefined();
    expect(bundleIn(['bun', '/x/src/host/main.tsx', '/a/My Notes.app/', '--wait'])).toBe(
      '/a/My Notes.app',
    );
    expect(bundleIn(['/a/B.app/Contents/Frameworks/Linux-x86_64/yuzu-host'])).toBe('/a/B.app');
    expect(bundleIn(['ls', '/a/B.app'])).toBeUndefined();
  });

  it('give addresses and machines', () => {
    expect(addressOf('0100007F:0050')).toBe('127.0.0.1:80');
    expect(addressOf('00000000000000000000000001000000:01BB')).toBe('[::1]:443');
    const head = new Uint8Array(20);
    head.set([0x7f, 0x45, 0x4c, 0x46, 2, 1], 0);
    head.set([183, 0], 18);
    expect(machineIn(head)).toBe('aarch64');
    expect(machineIn(new Uint8Array(3))).toBeNull();
  });

  it('make a pressure of the time that something waited', () => {
    expect(pressureFrom('some avg10=0.00 avg60=0', 0.9)).toBeLessThan(0.01);
    expect(pressureFrom('some avg10=20.00 avg60=0', 0.9)).toBeCloseTo(0.75, 2);
    // Full is not the same as waiting, and without the word of the kernel it is all there is.
    expect(pressureFrom('some avg10=0.00', 0)).toBeLessThan(0.5);
    expect(pressureFrom(null, 0)).toBe(1);
  });
});

describe('connections', () => {
  const entry = (sent: number, received: number): string =>
    `ESTAB 0 0 10.0.0.2:1 1.1.1.1:443 users:(("a",pid=42,fd=3),("a",pid=42,fd=4)) ino:5 sk:1f cgroup:/x\n\t cubic bytes_sent:${sent} bytes_acked:1 bytes_received:${received} segs_out:3 segs_in:2`;

  it('count for the process that has them, also after they are closed', async () => {
    expect(flowsOf(`${entry(100, 50)}\nLISTEN 0 1 *:1 *:*`)).toHaveLength(1);
    const texts = [entry(100, 50), entry(180, 60), ''];
    const sockets = new Sockets(async () => texts.shift() ?? '');
    machine();
    program(42, 1000);
    const collector = new Collector({ roots: roots(), me: 1000, sockets });
    const sent = async () => (await collector.read()).processes[0]?.sentBytes;
    expect([await sent(), await sent(), await sent()]).toEqual([100, 180, 180]);
  });
});

describe('the end of a process', () => {
  const failing = (code: string) => () => {
    throw Object.assign(new Error(code), { code });
  };

  it('is asked of the system, and never of all processes or the first one', () => {
    const kill = vi.fn();
    expect(endProcess(42, false, kill)).toBe('done');
    expect(kill).toHaveBeenCalledWith(42, 'SIGTERM');
    expect(endProcess(42, true, kill)).toBe('done');
    expect(kill).toHaveBeenLastCalledWith(42, 'SIGKILL');
    for (const pid of [0, 1, -1, -42, 1.5]) expect(endProcess(pid, true, kill)).toBe('denied');
    expect(kill).toHaveBeenCalledTimes(2);
    expect(endProcess(42, false, failing('EPERM'))).toBe('denied');
    expect(endProcess(42, false, failing('ESRCH'))).toBe('gone');
  });

  it('knows a wrong password from a person who may not', () => {
    expect(adminAnswer(0, '')).toBe('done');
    expect(adminAnswer(1, 'Sorry, try again.\nsudo: 1 incorrect password attempt')).toBe('wrong');
    expect(adminAnswer(1, 'mina is not in the sudoers file.')).toBe('denied');
    expect(adminAnswer(1, 'kill: (42) - No such process')).toBe('gone');
  });
});

describe.runIf(process.platform === 'linux')('this very system', () => {
  it('has this process in it, with real numbers', async () => {
    const collector = new Collector();
    await collector.read();
    const reading = await collector.read();
    const own = reading.processes.find(({ pid }) => pid === process.pid);
    expect(own).toMatchObject({ own: true, parent: process.ppid });
    expect(own?.memory).toBeGreaterThan(10_000_000);
    expect(own?.cpuMs).toBeGreaterThan(0);
    expect(reading.memory.total).toBeGreaterThan(100_000_000);
    expect(reading.cores.length).toBeGreaterThan(0);
    expect(readOpen(collector.roots, process.pid).libraries.length).toBeGreaterThan(0);
  });
});
