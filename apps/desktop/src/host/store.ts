/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StorePort } from '@kgx/desktop';

const safeName = (name: string): string => name.replace(/[^a-zA-Z0-9._-]+/g, '_');

/**
 * Atomic disk-backed `StorePort` so shell settings, notes, calendar, clock, widgets,
 * and shortcuts persist across native launches and selective host restarts.
 */
export function createDiskStore(stateDir: string, name: string): StorePort {
  const dir = join(stateDir, 'stores');
  const file = join(dir, `${safeName(name)}.json`);
  return {
    load() {
      try {
        return readFileSync(file, 'utf8');
      } catch {
        return null;
      }
    },
    save(text: string) {
      try {
        mkdirSync(dir, { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        writeFileSync(tmp, text, 'utf8');
        renameSync(tmp, file);
      } catch (error) {
        console.error(`yuzuos-stand: failed saving store "${name}":`, error);
      }
    },
  };
}
