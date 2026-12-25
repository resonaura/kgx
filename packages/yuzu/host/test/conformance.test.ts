/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { appHostConformance } from '@kgx/app/testing';
import { describe, it } from 'vitest';
import { yuzuHostConformance } from '../src/testing/index.js';
import { system } from './system.js';

const create = () => system().host('files');

describe('a system in memory', () => {
  for (const { name, run } of yuzuHostConformance({ create })) it(name, run);
  for (const { name, run } of appHostConformance({ create })) it(`as an app host, ${name}`, run);
});
