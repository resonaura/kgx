/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// The thread that reads the files of a person for the search.

import { constants, setPriority } from 'node:os';
import { workerData } from 'node:worker_threads';
import { serve } from '@kgx/yuzu-data/serve';
import { openIndex } from './data.js';

const list = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((one) => typeof one === 'string') : [];

const options: unknown = workerData;
if (typeof options !== 'object' || options === null) throw new Error('There is no such index.');
const { file, roots, without }: Partial<Record<'file' | 'roots' | 'without', unknown>> = options;
if (typeof file !== 'string') throw new Error('There is no such index.');
// On Linux this is of the thread alone; elsewhere it would slow the whole program.
if (process.platform === 'linux') setPriority(0, constants.priority.PRIORITY_LOW);

const { refresh, search, close } = openIndex({ file, roots: list(roots), without: list(without) });
serve({ refresh, search, close });
