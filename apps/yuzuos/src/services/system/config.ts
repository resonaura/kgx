/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  mergeWishesConfig,
  readWishes,
  splitWishesConfig,
  WISHES,
  type StorePort,
} from '@kgx/desktop';
import type { Env } from '@kgx/yuzu-registry/node';
import {
  configDomainFile,
  configSearchFolders,
  sessionFile,
  stateFile,
  type ConfigDomain,
} from '../../apps/folders.js';

const DOMAINS: readonly ConfigDomain[] = ['appearance', 'wallpaper', 'desktop'];

function readJsonFile(path: string, report: (message: string) => void): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as unknown;
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
      report(`Config ${path} could not be read: ${String(error)}`);
    }
    return undefined;
  }
}

function writeJsonAtomic(file: string, value: unknown, report: (message: string) => void): void {
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(`${file}.new`, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
    renameSync(`${file}.new`, file);
  } catch (error) {
    report(`Config ${file} could not be saved: ${String(error)}`);
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * XDG-compliant layered configuration store for Linux YuzuOS:
 * - Reads system defaults from `$XDG_CONFIG_DIRS/yuzuos/*.json` (e.g. `/etc/xdg/yuzuos/`),
 *   layered beneath user overrides in `$XDG_CONFIG_HOME/yuzuos/{appearance,wallpaper,desktop}.json`.
 * - Keeps ephemeral window/space state separate in `$XDG_STATE_HOME/yuzuos/session.json`.
 * - Transparently migrates legacy `$XDG_STATE_HOME/yuzuos/desktop.json` on first load.
 */
export function openLayeredConfigStore(env: Env, report: (message: string) => void): StorePort {
  const searchDirs = configSearchFolders(env);
  const sessionPath = sessionFile(env);
  const legacyPath = stateFile(env);

  return {
    load: () => {
      const mergedDomains: Record<ConfigDomain, Record<string, unknown>> = {
        appearance: {},
        wallpaper: {},
        desktop: {},
      };
      let foundAnyConfig = false;

      // Lowest precedence (/etc/xdg/yuzuos) -> highest precedence (~/.config/yuzuos)
      for (const dir of searchDirs.toReversed()) {
        for (const domain of DOMAINS) {
          const parsed = readJsonFile(join(dir, `${domain}.json`), report);
          if (isRecord(parsed)) {
            Object.assign(mergedDomains[domain], parsed);
            foundAnyConfig = true;
          }
        }
      }

      const sessionRaw = readJsonFile(sessionPath, report);
      const sessionDesktop =
        isRecord(sessionRaw) && typeof sessionRaw.desktop === 'string'
          ? sessionRaw.desktop
          : undefined;

      // Transparent fallback to legacy combined desktop.json if split files are absent.
      if (!foundAnyConfig || sessionDesktop === undefined) {
        const legacyRaw = readJsonFile(legacyPath, report);
        if (isRecord(legacyRaw)) {
          const desktop =
            sessionDesktop ??
            (typeof legacyRaw.desktop === 'string' ? legacyRaw.desktop : undefined);
          if (desktop !== undefined) {
            const baseWishes = readWishes(legacyRaw.wishes, WISHES);
            const wishes = foundAnyConfig
              ? mergeWishesConfig(mergedDomains, baseWishes)
              : baseWishes;
            return JSON.stringify({ desktop, wishes });
          }
        }
      }

      if (!foundAnyConfig && sessionDesktop === undefined) return null;
      const rawWishes: Record<string, unknown> = {};
      for (const domain of DOMAINS) Object.assign(rawWishes, mergedDomains[domain]);
      return JSON.stringify({ desktop: sessionDesktop ?? '', wishes: rawWishes });
    },

    save: (text) => {
      try {
        const parsed: unknown = JSON.parse(text);
        if (!isRecord(parsed)) return;
        if (typeof parsed.desktop === 'string') {
          writeJsonAtomic(sessionPath, { schemaVersion: 1, desktop: parsed.desktop }, report);
        }
        if (isRecord(parsed.wishes)) {
          const split = splitWishesConfig(readWishes(parsed.wishes, WISHES));
          for (const domain of DOMAINS) {
            writeJsonAtomic(configDomainFile(env, domain), split[domain], report);
          }
        }
      } catch (error) {
        report(`The session configuration could not be persisted: ${String(error)}`);
      }
    },
  };
}
