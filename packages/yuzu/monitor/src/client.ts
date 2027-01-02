/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { OpenThings, Reading, SystemMonitorBackend } from '@kgx/desktop/programs';
import { connect, type Line } from '@kgx/yuzu-data/client';
import { endAsAdmin, endProcess } from './end.js';
import { readDarwinOpen, readDarwinSample, readDarwinSystem } from './read/darwin.js';
import { readWindowsOpen, readWindowsSample, readWindowsSystem } from './read/win32.js';

const OWN = new URL(import.meta.resolve('@kgx/yuzu-monitor/collector'));

export interface MonitorOptions {
  readonly report: (error: unknown) => void;
  readonly script?: URL;
}

function directPlatformMonitor(
  report: (error: unknown) => void,
  platform: 'darwin' | 'win32',
): SystemMonitorBackend {
  const read = platform === 'darwin' ? readDarwinSystem : readWindowsSystem;
  const open = platform === 'darwin' ? readDarwinOpen : readWindowsOpen;
  const sample = platform === 'darwin' ? readDarwinSample : readWindowsSample;
  return {
    watch: (everyMs, listener) => {
      let stopped = false;
      let timer: NodeJS.Timeout | undefined;
      const next = async (): Promise<void> => {
        const from = performance.now();
        try {
          const reading = await read();
          if (!stopped) listener(reading);
        } catch (error) {
          report(error);
        }
        if (!stopped) {
          timer = setTimeout(
            () => void next(),
            Math.max(400, everyMs - (performance.now() - from)),
          );
        }
      };
      void next();
      return () => {
        stopped = true;
        clearTimeout(timer);
      };
    },
    open,
    sample,
    end: async (pid, force) => endProcess(pid, force),
    ...(platform === 'darwin'
      ? { endAsAdmin: (pid, force, password) => endAsAdmin(pid, force, password) }
      : {}),
  };
}

/**
 * Cross-platform system monitor: uses the dedicated Linux `/proc` worker thread on Linux,
 * native macOS `ps`/`vm_stat`/`pmset`/`lsof` on macOS, and PowerShell/Win32 APIs on Windows.
 */
export function createSystemMonitor(options: MonitorOptions): SystemMonitorBackend {
  if (process.platform === 'darwin') return directPlatformMonitor(options.report, 'darwin');
  if (process.platform === 'win32') return directPlatformMonitor(options.report, 'win32');
  return linuxMonitor(options);
}

/** The monitor of this Linux system. Its thread starts with the first thing that is asked. */
export function linuxMonitor({ report, script = OWN }: MonitorOptions): SystemMonitorBackend {
  let line: Promise<Line> | undefined;
  const ask = async (method: string, ...args: readonly unknown[]): Promise<unknown> => {
    line ??= connect({}, script);
    try {
      return await (await line).ask(method, ...args);
    } catch (error) {
      // A thread that has ended is no use for the next question.
      if (method === 'read') line = undefined;
      throw error;
    }
  };
  return {
    watch: (everyMs, listener) => {
      let stopped = false;
      let timer: NodeJS.Timeout | undefined;
      const next = async (): Promise<void> => {
        const from = performance.now();
        try {
          // The other end is this package itself.
          const reading = (await ask('read')) as Reading;
          if (!stopped) listener(reading);
        } catch (error) {
          report(error);
        }
        // A slow system is read less often, and never twice at once.
        if (!stopped)
          timer = setTimeout(
            () => void next(),
            Math.max(200, everyMs - (performance.now() - from)),
          );
      };
      void next();
      return () => {
        stopped = true;
        clearTimeout(timer);
      };
    },
    open: async (pid) => (await ask('open', pid)) as OpenThings,
    sample: async (pid) => (await ask('sample', pid)) as string,
    end: async (pid, force) => endProcess(pid, force),
    endAsAdmin: (pid, force, password) => endAsAdmin(pid, force, password),
  };
}
