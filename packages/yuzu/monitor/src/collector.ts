/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// The thread that reads the system, so that no window waits for it.

import { setTimeout as wait } from 'node:timers/promises';
import { serve } from '@kgx/yuzu-data/serve';
import { readDarwinOpen, readDarwinSample, readDarwinSystem } from './read/darwin.js';
import { Collector } from './read/index.js';
import { readOpen, readSample } from './read/open.js';
import { statOf } from './read/processes.js';
import { readWindowsOpen, readWindowsSample, readWindowsSystem } from './read/win32.js';

const collector = new Collector();

serve({
  read: () => {
    if (process.platform === 'darwin') return readDarwinSystem();
    if (process.platform === 'win32') return readWindowsSystem();
    return collector.read();
  },
  open: (pid: number) => {
    if (process.platform === 'darwin') return readDarwinOpen(pid);
    if (process.platform === 'win32') return readWindowsOpen(pid);
    return readOpen(collector.roots, pid);
  },
  sample: (pid: number) => {
    if (process.platform === 'darwin') return readDarwinSample(pid);
    if (process.platform === 'win32') return readWindowsSample(pid);
    return readSample(collector.roots, pid, statOf, (ms) => wait(ms));
  },
  close: () => undefined,
});
