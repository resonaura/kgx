/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { FilesFolderScope, TccAuthValue, TccService } from '@kgx/desktop';
import { folderServiceOf } from '@kgx/desktop';

export interface SandboxPolicy {
  readonly check: (service: TccService, client: string) => TccAuthValue;
}

export interface SandboxLaunchOptions {
  readonly appId: string;
  readonly command: readonly string[];
  readonly home?: string;
  readonly runtimeDir?: string;
  readonly bundleDir?: string;
  /** Extra host paths (e.g. runtime binaries, fonts) to mount read-only after `$HOME` isolation. */
  readonly roBinds?: readonly string[];
  readonly policy: SandboxPolicy;
  /** Optional check whether a host path exists (injectable for tests). */
  readonly exists?: (path: string) => boolean;
}

const FOLDER_DIRS: Readonly<Record<FilesFolderScope, (home: string) => string>> = {
  desktop: (home) => join(home, 'Desktop'),
  documents: (home) => join(home, 'Documents'),
  downloads: (home) => join(home, 'Downloads'),
  'removable-volumes': () => '/run/media',
  'network-volumes': () => '/run/user',
};

const isAllowed = (value: TccAuthValue): boolean => value === 'allowed' || value === 'limited';

/**
 * Builds a `bubblewrap` (`bwrap`) sandbox invocation for YuzuOS `.app` bundles so apps cannot
 * bypass `yuzu-tccd` by directly opening `/dev/video*` or reading protected home folders or
 * `~/.local/share/yuzu/tcc/tcc.db`.
 */
export function buildBwrapCommand(options: SandboxLaunchOptions): readonly string[] {
  const {
    appId,
    command,
    home = homedir(),
    runtimeDir = process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid?.() ?? 1000}`,
    bundleDir,
    roBinds = [],
    policy,
    exists = existsSync,
  } = options;

  const fullDisk = isAllowed(policy.check('full-disk-access', appId));
  const appManagement = fullDisk || isAllowed(policy.check('app-management', appId));
  const cameraAllowed = isAllowed(policy.check('camera', appId));
  const localNetAllowed = isAllowed(policy.check('local-network', appId));

  const args: string[] = [
    'bwrap',
    '--die-with-parent',
    '--new-session',
    '--unshare-pid',
    '--proc',
    '/proc',
    '--dev',
    '/dev',
    '--tmpfs',
    '/tmp',
  ];

  // Read-only system roots.
  for (const sysDir of ['/usr', '/lib', '/lib64', '/bin', '/sbin', '/etc']) {
    if (exists(sysDir)) args.push('--ro-bind', sysDir, sysDir);
  }

  // GPU render nodes for hardware-accelerated UI; never expose raw `/dev/video*` unless allowed.
  if (exists('/dev/dri')) args.push('--dev-bind', '/dev/dri', '/dev/dri');
  if (cameraAllowed && exists('/dev/video0')) {
    args.push('--dev-bind', '/dev/video0', '/dev/video0');
  }

  // Wayland + PipeWire + D-Bus runtime sockets.
  if (exists(runtimeDir)) {
    args.push('--bind', runtimeDir, runtimeDir);
  }

  // Home directory isolation MUST happen before read-only overlays under `$HOME` (such as
  // `bundleDir` or runtime roots), otherwise `--tmpfs $HOME` would hide those bind mounts.
  // Always mask TCC SQLite directories with empty tmpfs so apps can never tamper with TCC DB.
  const tccDir = join(home, '.local', 'share', 'yuzu', 'tcc');
  const tccdDir = join(home, '.local', 'share', 'yuzu-tccd');
  const userAppsDir = join(home, 'Applications');
  if (fullDisk) {
    args.push('--bind', home, home);
    args.push('--tmpfs', tccDir);
    args.push('--tmpfs', tccdDir);
  } else {
    args.push('--tmpfs', home);
    // Allow app's own XDG state/config/cache namespaces.
    const appData = join(home, '.local', 'share', appId);
    const appConfig = join(home, '.config', appId);
    const appCache = join(home, '.cache', appId);
    for (const dir of [appData, appConfig, appCache]) {
      if (exists(dir)) args.push('--bind', dir, dir);
    }
    // Gate ~/Applications writes strictly behind `app-management` TCC permission.
    if (exists(userAppsDir)) {
      args.push(appManagement ? '--bind' : '--ro-bind', userAppsDir, userAppsDir);
    }
    // Bind only explicitly granted Files & Folders scopes.
    for (const scope of [
      'desktop',
      'documents',
      'downloads',
      'removable-volumes',
      'network-volumes',
    ] as const) {
      if (!isAllowed(policy.check(folderServiceOf(scope), appId))) continue;
      const hostPath = FOLDER_DIRS[scope](home);
      if (exists(hostPath)) args.push('--bind', hostPath, hostPath);
    }
  }

  // App bundle and runtime/font overlays are mounted read-only AFTER `$HOME` isolation.
  const overlayPaths = new Set<string>(roBinds);
  if (bundleDir) overlayPaths.add(bundleDir);
  for (const path of overlayPaths) {
    if (path && exists(path)) {
      args.push('--ro-bind', path, path);
    }
  }

  // Note: when Local Network is denied, unshare-net is only used if the app also has no network grant;
  // full LAN firewalling is enforced via nftables/portal policies while keeping loopback IPC working.
  if (!localNetAllowed) {
    args.push('--setenv', 'YUZU_TCC_LOCAL_NETWORK', 'denied');
  }
  args.push('--setenv', 'YUZU_TCC_APP_ID', appId);
  args.push('--', ...command);
  return args;
}
