/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { guarded } from '../programs/broken.js';
import { createPrograms } from './programs.js';

/** The programs of the desktop on a page, where they all draw in one tree: each has its guard. */
export const createGuardedPrograms = (...parts: Parameters<typeof createPrograms>) =>
  guarded(createPrograms(...parts));
