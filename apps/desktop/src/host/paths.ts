/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { toPosixPath } from '@kgx/yuzu-host/node';

export interface StandPaths {
  /** Native host OS path where YuzuOS Dev Stand stores preferences & JSON app stores. */
  readonly stateDir: string;
  /** Native host OS path of the YuzuOS sandbox directory (read/write even in Sandbox mode). */
  readonly sandboxHostRoot: string;
  /** Canonical POSIX path of the YuzuOS sandbox root for `FsService`. */
  readonly sandboxPosixRoot: string;
  /** Canonical POSIX path of the real host user's home directory. */
  readonly hostHomePosix: string;
  readonly configFile: string;
}

export interface StandConfig {
  /** Enabled by default: everything outside `sandboxPosixRoot` is strictly read-only. */
  readonly sandboxEnabled: boolean;
  /** Whether the unobtrusive floating VM Host Control pill is shown at the top edge. */
  readonly showHostBar: boolean;
}

export const DEFAULT_STAND_CONFIG: StandConfig = {
  sandboxEnabled: true,
  showHostBar: true,
};

export function resolveStandPaths(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = homedir(),
): StandPaths {
  let stateDir: string;
  if (env.YUZU_STAND_STATE_DIR?.trim()) {
    stateDir = env.YUZU_STAND_STATE_DIR.trim();
  } else if (platform === 'darwin') {
    stateDir = join(home, 'Library', 'Application Support', 'YuzuOS Dev');
  } else if (platform === 'win32') {
    stateDir = join(env.APPDATA || join(home, 'AppData', 'Roaming'), 'YuzuOS Dev');
  } else {
    stateDir = join(env.XDG_DATA_HOME || join(home, '.local', 'share'), 'yuzuos-dev');
  }

  const sandboxHostRoot = env.YUZU_SANDBOX_ROOT?.trim() || join(home, 'YuzuOS');
  const sandboxPosixRoot = toPosixPath(sandboxHostRoot, platform);
  const hostHomePosix = toPosixPath(home, platform);
  const configFile = join(stateDir, 'stand-config.json');

  return {
    stateDir,
    sandboxHostRoot,
    sandboxPosixRoot,
    hostHomePosix,
    configFile,
  };
}

export function loadStandConfig(configFile: string): StandConfig {
  try {
    const raw = JSON.parse(readFileSync(configFile, 'utf8')) as Partial<StandConfig>;
    return {
      sandboxEnabled: typeof raw.sandboxEnabled === 'boolean' ? raw.sandboxEnabled : true,
      showHostBar: typeof raw.showHostBar === 'boolean' ? raw.showHostBar : true,
    };
  } catch {
    return DEFAULT_STAND_CONFIG;
  }
}

export function saveStandConfig(configFile: string, config: StandConfig): void {
  mkdirSync(dirname(configFile), { recursive: true });
  const tmp = `${configFile}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  renameSync(tmp, configFile);
}
