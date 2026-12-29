/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { SYSTEM_VERSION, type SystemInfoPort } from '@kgx/desktop/programs';
import type { StoragePort } from '@kgx/desktop';
import { openPrograms } from '../../apps/programs.js';
import { PROGRAMS } from '../../host/names.js';
import { systemBus } from '../bus.js';
import { cupsPrinting } from '../printing/start.js';
import { linuxInfo, type InfoParts } from './port.js';

export interface InfoStart {
  readonly storage: StoragePort;
  readonly wishes: InfoParts['wishes'];
  readonly report: (error: unknown) => void;
}

/** The report for a program that begins now. Nothing is asked before a section is looked at. */
export function startInfo({ storage, wishes, report }: InfoStart): SystemInfoPort {
  return linuxInfo({
    version: SYSTEM_VERSION,
    storage,
    printing: cupsPrinting(report),
    wishes,
    programs: async () => {
      const { env } = process;
      const bundles = env[PROGRAMS];
      if (bundles === undefined) throw new Error('The shell does not say where its programs are.');
      const system = await systemBus().catch(() => null);
      const registry = await openPrograms({
        env,
        bundles,
        system,
        // This list is only read.
        trash: () => Promise.reject(new Error('Programs are removed in Files.')),
        report,
      });
      try {
        return registry.state().programs;
      } finally {
        await registry.close();
        system?.close();
      }
    },
  });
}
