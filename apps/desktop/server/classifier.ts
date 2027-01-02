/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type ReloadScope =
  'ignore' | 'program' | 'shell-ui' | 'host-service' | 'proxy' | 'native-rust';

export interface ChangeClassification {
  readonly scope: ReloadScope;
  /** Affected desktop program ID when `scope === 'program'` (e.g. `'cinema'`, `'files'`). */
  readonly programId?: string;
  readonly path: string;
  readonly summary: string;
}

const PROGRAM_DIR_TO_ID: Readonly<Record<string, string>> = {
  movies: 'cinema',
  explorer: 'files',
  notes: 'notes',
  editor: 'editor',
  viewer: 'viewer',
  photos: 'photos',
  weather: 'weather',
  calendar: 'calendar',
  clock: 'clock',
  calculator: 'calculator',
  terminal: 'terminal',
  monitor: 'monitor',
  fonts: 'fonts',
  locator: 'locator',
  messages: 'messages',
  music: 'music',
  'phone-mirror': 'phone-mirror',
  'app-store': 'app-store',
  stocks: 'stocks',
  maps: 'maps',
  mail: 'mail',
  contacts: 'contacts',
  reminders: 'reminders',
  shortcuts: 'shortcuts',
  voice: 'voice',
};

const PROGRAM_FILE_TO_ID: Readonly<Record<string, string>> = {
  'settings.tsx': 'settings',
  'files.tsx': 'files',
  'keyboard.tsx': 'settings',
  'looks.tsx': 'settings',
  'finding.tsx': 'settings',
};

const IGNORED_SEGMENT =
  /(?:^|\/)(?:node_modules|dist|target|\.turbo|\.cache|\.git|coverage|fixtures)(?:\/|$)/;
const IGNORED_FILE = /(?:\.test\.|\.spec\.|\.md$|\.lock$|\.DS_Store$|~$|\.tmp$)/i;

/**
 * Classifies a changed workspace file into the narrowest possible atomic reload scope
 * so the dev server never reboots the entire desktop when a single app, UI module, or
 * proxy handler changed.
 */
export function classifyWorkspaceChange(rawRelativePath: string): ChangeClassification {
  const path = rawRelativePath.replaceAll('\\', '/').replace(/^\.\/+/, '');
  if (!path || IGNORED_SEGMENT.test(path) || IGNORED_FILE.test(path)) {
    return { scope: 'ignore', path, summary: 'Ignored non-runtime artifact' };
  }

  // Native Rust engine sources require explicit cargo rebuild (never crash live session)
  if (path.startsWith('crates/engine/') && /\.(rs|toml|wgsl|metal|c|h)$/.test(path)) {
    return {
      scope: 'native-rust',
      path,
      summary: 'Rust engine changed (run pnpm build:native when ready)',
    };
  }

  // Hardened proxy modules hot-reload inside the dev server without touching the desktop
  if (path.startsWith('apps/desktop/server/proxy')) {
    return {
      scope: 'proxy',
      path,
      summary: 'Reloading hardened network proxy policy in-place',
    };
  }

  // Atomic per-program hot-swap inside packages/components/desktop/src/programs/*
  const progMatch = /^packages\/components\/desktop\/src\/programs\/([^/]+)(?:\/|$)/.exec(path);
  if (progMatch) {
    const seg = progMatch[1]!;
    const byDir = PROGRAM_DIR_TO_ID[seg];
    if (byDir) {
      return {
        scope: 'program',
        programId: byDir,
        path,
        summary: `Atomic hot-swap for program "${byDir}"`,
      };
    }
    const byFile = PROGRAM_FILE_TO_ID[seg];
    if (byFile) {
      return {
        scope: 'program',
        programId: byFile,
        path,
        summary: `Atomic hot-swap for program "${byFile}"`,
      };
    }
  }

  // Settings pages map directly to the Settings program
  if (path.startsWith('packages/components/desktop/src/settings/')) {
    return {
      scope: 'program',
      programId: 'settings',
      path,
      summary: 'Atomic hot-swap for program "settings"',
    };
  }

  // Native host services / OS adapters / sandbox / monitor -> restart only native host
  if (
    path.startsWith('apps/desktop/src/host/') ||
    path === 'apps/desktop/src/native.tsx' ||
    path.startsWith('packages/yuzu/') ||
    path.startsWith('packages/platform/')
  ) {
    return {
      scope: 'host-service',
      path,
      summary: 'Restarting native OS host layer (sandbox & browser server preserved)',
    };
  }

  // Desktop shell UI, UI kit, themes, renderers, shaders, stand UI -> in-place React root swap
  if (
    path.startsWith('packages/components/') ||
    path.startsWith('packages/core/') ||
    path.startsWith('packages/themes/') ||
    path.startsWith('packages/renderers/') ||
    path.startsWith('packages/graphics/') ||
    path.startsWith('apps/desktop/src/ui/') ||
    path.startsWith('apps/desktop/src/web')
  ) {
    return {
      scope: 'shell-ui',
      path,
      summary: 'Hot-reloading desktop UI tree inside existing native/WASM window',
    };
  }

  return { scope: 'ignore', path, summary: 'Outside desktop dev stand reload scope' };
}
