/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// The thread that reads the system, so that no window waits for it.

import { setTimeout as wait } from 'node:timers/promises';
import { serve } from '@kgx/yuzu-data/serve';
import { Collector } from './read/index.js';
import { readOpen, readSample } from './read/open.js';
import { statOf } from './read/processes.js';

const collector = new Collector();

serve({
  read: () => collector.read(),
  open: (pid: number) => readOpen(collector.roots, pid),
  sample: (pid: number) => readSample(collector.roots, pid, statOf, (ms) => wait(ms)),
  close: () => undefined,
});
