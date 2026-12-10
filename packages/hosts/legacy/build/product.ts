/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

// Product identity and repository layout for legacy Windows packaging (package.ts, the NSIS
// script). Pass `--product <file.json>` to package an app; `products/haus.json` reproduces the
// Haus release. Internal toolchain names (target triples, HAUS_* linker variables, the QuickJS
// require global, the embedded bundle name) are contracts with crates/engine/packages/host-legacy
// and are deliberately not configurable here.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface LegacyLayout {
  /** package.json whose `version` is the release version. */
  readonly versionPackage: string;
  /** Output root for Win95/Win2K executables and every `dist-*` directory. */
  readonly outRoot: string;
  /** Cargo target directory holding `<triple>/release-xp/<exe>` for XP builds. */
  readonly xpTargetDir: string;
  readonly verifyWin95: string;
  readonly verifyXp: string;
  readonly engineNotice?: string;
  readonly runtimeApacheNotice?: string;
  readonly runtimeGplNotice?: string;
  readonly reference?: {
    readonly toolchainManifest: string;
    readonly entry: string;
    readonly preview: string;
    readonly canvas: string;
    readonly nativePackage: string;
  };
  readonly licenses: {
    readonly engine: string;
    readonly runtimeApache: string;
    readonly runtimeGpl: string;
  };
}

export interface LegacyProduct {
  /** Display name, e.g. `KazumiGX App`; titles the README, update notes and installer. */
  readonly name: string;
  /** Folder name: staging, install directory, Start menu, shortcut. */
  readonly shortName: string;
  readonly publisher: string;
  /** Executable stem: `<exeBase>-xp.exe`, `-win2k.exe`, `-win95.exe`. */
  readonly exeBase: string;
  /** `<zipBase>-<version>-<suffix>.zip` and `<setupBase>-<version>-<suffix>.exe`. */
  readonly zipBase: string;
  readonly setupBase: string;
  /** HKLM key under `Software\` and the Add/Remove Programs id. */
  readonly registryKey: string;
  readonly uninstallId: string;
  /** Where update manifests point (`--base-url` overrides). */
  readonly releaseBaseUrl: string;
  /** Environment variable holding the PEM Ed25519 update signing key. */
  readonly signingKeyEnv: string;
  /** Command-line flag for an extra "Preview Mode" shortcut, or empty for none. */
  readonly previewArgs: string;
  /** README "Run modes"/notes lines; `{exe}` is replaced with the executable name. */
  readonly readme: readonly string[];
  readonly layout: LegacyLayout;
}

/** KazumiGX's own layout and a placeholder identity; real apps pass `--product`. */
export const KGX_PRODUCT: LegacyProduct = {
  name: 'KazumiGX App',
  shortName: 'KazumiGX App',
  publisher: 'KazumiGX contributors',
  exeBase: 'kgx-app',
  zipBase: 'KazumiGX-App',
  setupBase: 'KazumiGX-App-Setup',
  registryKey: 'KazumiGX\\App',
  uninstallId: 'KazumiGXApp',
  releaseBaseUrl: 'https://example.invalid/releases',
  signingKeyEnv: 'KGX_UPDATE_SIGNING_KEY_PEM',
  previewArgs: '',
  readme: ['Run modes:', '  {exe}            Launch the application'],
  layout: {
    versionPackage: 'package.json',
    outRoot: 'out/legacy',
    xpTargetDir: 'crates/engine/packages/host-legacy/target',
    verifyWin95: 'packages/hosts/legacy/verify/verify-pe-win95.mjs',
    verifyXp: 'packages/hosts/legacy/verify/verify-pe-xp.mjs',
    licenses: {
      engine: 'crates/engine/LICENSE',
      runtimeApache: 'crates/engine/runtime/LICENSE-APACHE',
      runtimeGpl: 'crates/engine/runtime/LICENSE-GPL',
    },
  },
};

const NAME = /^[\w .()-]{1,64}$/;
const STEM = /^[A-Za-z0-9][\w.-]{0,63}$/;
const REG = /^[\w .-]+(?:\\[\w .-]+)*$/;
const RELATIVE = (value: string) => !value.startsWith('/') && !/^[A-Za-z]:/.test(value) && !value.split(/[\\/]/).includes('..');

function fail(field: string): never {
  throw new Error(`Invalid legacy product field: ${field}`);
}

function text(value: unknown, field: string, pattern: RegExp): string {
  if (typeof value !== 'string' || !pattern.test(value)) fail(field);
  return value;
}

function notice(value: unknown, field: string): string | undefined {
  return value === undefined ? undefined : text(value, field, STEM);
}

function path(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value || !RELATIVE(value)) fail(field);
  return value;
}

/**
 * Validates a product description. Values reach file names, the registry and NSIS defines, so
 * they are restricted to plain characters; layout paths must stay inside the repository.
 */
export function parseProduct(raw: unknown): LegacyProduct {
  if (typeof raw !== 'object' || raw === null) fail('(root)');
  const p = raw as Record<string, unknown>;
  const layout = (p.layout ?? {}) as Record<string, unknown>;
  const licenses = (layout.licenses ?? {}) as Record<string, unknown>;
  const reference = layout.reference as Record<string, unknown> | undefined;
  const url = text(p.releaseBaseUrl, 'releaseBaseUrl', /^https:\/\/[^\s"'`$]+$/).replace(/\/+$/, '');
  if (!Array.isArray(p.readme) || p.readme.some((line) => typeof line !== 'string' || /[\r\n]/.test(line))) {
    fail('readme');
  }
  return {
    name: text(p.name, 'name', NAME),
    shortName: text(p.shortName, 'shortName', NAME),
    publisher: text(p.publisher, 'publisher', NAME),
    exeBase: text(p.exeBase, 'exeBase', STEM),
    zipBase: text(p.zipBase, 'zipBase', STEM),
    setupBase: text(p.setupBase, 'setupBase', STEM),
    registryKey: text(p.registryKey, 'registryKey', REG),
    uninstallId: text(p.uninstallId, 'uninstallId', STEM),
    releaseBaseUrl: url,
    signingKeyEnv: text(p.signingKeyEnv, 'signingKeyEnv', /^[A-Z][A-Z0-9_]{0,63}$/),
    previewArgs: text(p.previewArgs ?? '', 'previewArgs', /^(?:--[a-z][a-z-]{0,31})?$/),
    readme: p.readme as string[],
    layout: {
      versionPackage: path(layout.versionPackage, 'layout.versionPackage'),
      outRoot: path(layout.outRoot, 'layout.outRoot'),
      xpTargetDir: path(layout.xpTargetDir, 'layout.xpTargetDir'),
      verifyWin95: path(layout.verifyWin95, 'layout.verifyWin95'),
      verifyXp: path(layout.verifyXp, 'layout.verifyXp'),
      engineNotice: notice(layout.engineNotice, 'layout.engineNotice'),
      runtimeApacheNotice: notice(layout.runtimeApacheNotice, 'layout.runtimeApacheNotice'),
      runtimeGplNotice: notice(layout.runtimeGplNotice, 'layout.runtimeGplNotice'),
      reference: reference && {
        toolchainManifest: path(reference.toolchainManifest, 'layout.reference.toolchainManifest'),
        entry: path(reference.entry, 'layout.reference.entry'),
        preview: path(reference.preview, 'layout.reference.preview'),
        canvas: path(reference.canvas, 'layout.reference.canvas'),
        nativePackage: text(reference.nativePackage, 'layout.reference.nativePackage', /^@[a-z0-9-]+\/[a-z0-9-]+$/),
      },
      licenses: {
        engine: path(licenses.engine, 'layout.licenses.engine'),
        runtimeApache: path(licenses.runtimeApache, 'layout.licenses.runtimeApache'),
        runtimeGpl: path(licenses.runtimeGpl, 'layout.licenses.runtimeGpl'),
      },
    },
  };
}

export function loadProduct(file: string | null): LegacyProduct {
  if (!file) return KGX_PRODUCT;
  const target = resolve(file);
  if (!existsSync(target)) throw new Error(`Legacy product file not found: ${target}`);
  return parseProduct(JSON.parse(readFileSync(target, 'utf8')));
}
