/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(HERE, '..');
const REPO_ROOT = resolve(APP_ROOT, '../..');
const BUNDLE_NAME = 'YuzuOS Dev.app';
const BUNDLE_ID = 'com.kazumigx.yuzuos.dev';
const BUNDLE_DIR = resolve(APP_ROOT, 'dist', BUNDLE_NAME);
const CONTENTS = join(BUNDLE_DIR, 'Contents');
const MACOS_DIR = join(CONTENTS, 'MacOS');
const RESOURCES_DIR = join(CONTENTS, 'Resources');
const RUNTIME_BIN = join(MACOS_DIR, 'YuzuOS Dev');
const LAUNCHER_BIN = join(MACOS_DIR, 'yuzuos-dev');
const SOURCE_ICNS = resolve(APP_ROOT, 'assets/yuzu.icns');

const BUN_ENTITLEMENTS_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "https://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.cs.allow-dyld-environment-variables</key><true/>
  <key>com.apple.security.cs.allow-jit</key><true/>
  <key>com.apple.security.cs.allow-unsigned-executable-memory</key><true/>
  <key>com.apple.security.cs.disable-executable-page-protection</key><true/>
  <key>com.apple.security.cs.disable-library-validation</key><true/>
</dict>
</plist>
`;

function resolveBunBinary(): string {
  try {
    const out = execFileSync('which', ['bun'], { encoding: 'utf8' }).trim();
    if (out) return out;
  } catch {
    // Fall back to default install location.
  }
  return `${process.env.HOME ?? ''}/.bun/bin/bun`;
}

/**
 * Finds a stable local code-signing identity (e.g. "Resonaura Local Code Signing" or an Apple
 * Development certificate) so macOS TCC Accessibility permissions persist cleanly across rebuilds.
 */
function resolveSigningIdentity(): string {
  if (process.env.YUZU_CODESIGN_IDENTITY) return process.env.YUZU_CODESIGN_IDENTITY;
  try {
    const out = execFileSync('security', ['find-identity', '-v', '-p', 'codesigning'], {
      encoding: 'utf8',
    });
    const matches = [...out.matchAll(/^\s*\d+\)\s+([0-9A-F]{40})\s+"([^"]+)"/gm)];
    const preferred =
      matches.find((m) => /Resonaura|Apple Development|Developer ID/i.test(m[2] ?? '')) ??
      matches[0];
    if (preferred?.[1]) return preferred[1];
  } catch {
    // Keychain unavailable; fall back to ad-hoc signing.
  }
  return '-';
}

function buildInfoPlist(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>YuzuOS Dev</string>
  <key>CFBundleExecutable</key>
  <string>yuzuos-dev</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>${BUNDLE_ID}</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>YuzuOS Dev</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>0.1.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSSupportsAutomaticGraphicsSwitching</key>
  <true/>
</dict>
</plist>
`;
}

function cloneRuntimeIntoBundle(bunBin: string): void {
  rmSync(RUNTIME_BIN, { force: true });
  try {
    execFileSync('cp', ['-c', bunBin, RUNTIME_BIN], { stdio: 'ignore' });
  } catch {
    copyFileSync(bunBin, RUNTIME_BIN);
  }
  chmodSync(RUNTIME_BIN, 0o755);
}

/**
 * Compiles a tiny native Mach-O launcher (`Contents/MacOS/yuzuos-dev`) so macOS `codesign`
 * seals the `.app` bundle with a valid binary `CFBundleExecutable` bound to `Info.plist`.
 */
function buildNativeLauncher(bunBin: string): void {
  const cEscape = (s: string): string => s.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
  const nativeEntry = resolve(APP_ROOT, 'src/native.tsx');
  const srcPath = join(tmpdir(), `yuzuos-dev-launcher-${process.pid}.c`);
  const cSource = `#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

int main(int argc, char **argv) {
  const char *old_path = getenv("PATH");
  char new_path[4096];
  snprintf(new_path, sizeof(new_path), "/opt/homebrew/bin:/usr/local/bin:${cEscape(dirname(bunBin))}:%s", old_path ? old_path : "/usr/bin:/bin");
  setenv("PATH", new_path, 1);
  if (chdir("${cEscape(REPO_ROOT)}") != 0) return 1;

  char **args = calloc((size_t)(argc + 4), sizeof(char *));
  if (!args) return 1;
  int i = 0;
  args[i++] = "${cEscape(RUNTIME_BIN)}";
  args[i++] = "--conditions=development";
  args[i++] = "${cEscape(nativeEntry)}";
  for (int a = 1; a < argc; a++) {
    if (strncmp(argv[a], "-psn_", 5) == 0) continue;
    args[i++] = argv[a];
  }
  args[i] = NULL;
  execv("${cEscape(RUNTIME_BIN)}", args);
  perror("execv YuzuOS Dev");
  return 1;
}
`;
  writeFileSync(srcPath, cSource, 'utf8');
  try {
    execFileSync('cc', ['-O2', '-o', LAUNCHER_BIN, srcPath], { stdio: 'ignore' });
    chmodSync(LAUNCHER_BIN, 0o755);
  } finally {
    rmSync(srcPath, { force: true });
  }
}

function signBundle(): void {
  if (process.platform !== 'darwin') return;
  const identity = resolveSigningIdentity();
  const entPath = join(tmpdir(), `yuzuos-dev-entitlements-${process.pid}.plist`);
  writeFileSync(entPath, BUN_ENTITLEMENTS_PLIST, 'utf8');
  try {
    // Sign the cloned Bun runtime with its JIT entitlements + our bundle ID.
    execFileSync(
      'codesign',
      [
        '--force',
        '--sign',
        identity,
        '--identifier',
        BUNDLE_ID,
        '--entitlements',
        entPath,
        RUNTIME_BIN,
      ],
      { stdio: 'ignore' },
    );
    // Seal the entire .app bundle (binding Info.plist + yuzuos-dev launcher to the same identity).
    execFileSync(
      'codesign',
      [
        '--force',
        '--sign',
        identity,
        '--identifier',
        BUNDLE_ID,
        '--entitlements',
        entPath,
        BUNDLE_DIR,
      ],
      { stdio: 'ignore' },
    );
  } finally {
    rmSync(entPath, { force: true });
  }
}

function isBundleSignedAndValid(): boolean {
  if (
    !existsSync(RUNTIME_BIN) ||
    !existsSync(LAUNCHER_BIN) ||
    !existsSync(join(CONTENTS, 'Info.plist')) ||
    !existsSync(join(RESOURCES_DIR, 'AppIcon.icns'))
  ) {
    return false;
  }
  try {
    execFileSync('codesign', ['--verify', '--deep', '--strict', BUNDLE_DIR], { stdio: 'ignore' });
    const info = spawnSync('codesign', ['-dv', RUNTIME_BIN], { encoding: 'utf8' });
    const text = `${info.stdout ?? ''}${info.stderr ?? ''}`;
    return info.status === 0 && text.includes(`Identifier=${BUNDLE_ID}`);
  } catch {
    return false;
  }
}

export function buildMacOsBundle(
  options: { readonly open?: boolean; readonly quiet?: boolean } = {},
): string {
  const bunBin = resolveBunBinary();
  rmSync(BUNDLE_DIR, { recursive: true, force: true });
  mkdirSync(MACOS_DIR, { recursive: true });
  mkdirSync(RESOURCES_DIR, { recursive: true });

  writeFileSync(join(CONTENTS, 'Info.plist'), buildInfoPlist(), 'utf8');
  if (!existsSync(SOURCE_ICNS)) {
    throw new Error(`Missing macOS app icon asset: ${SOURCE_ICNS}`);
  }
  copyFileSync(SOURCE_ICNS, join(RESOURCES_DIR, 'AppIcon.icns'));
  cloneRuntimeIntoBundle(bunBin);
  buildNativeLauncher(bunBin);
  signBundle();

  if (!options.quiet) {
    console.log(`Built signed macOS application bundle: ${BUNDLE_DIR} (icon: assets/yuzu.icns)`);
  }

  if (options.open && process.platform === 'darwin') {
    spawn('open', [BUNDLE_DIR], { detached: true, stdio: 'ignore' }).unref();
  }
  return BUNDLE_DIR;
}

/**
 * Ensures the signed `YuzuOS Dev.app` bundle exists on macOS without gratuitously re-signing it
 * on every run (preserving macOS TCC Accessibility trust).
 */
export function ensureMacOsAppBundle(): string {
  if (process.platform === 'darwin' && !isBundleSignedAndValid()) {
    buildMacOsBundle({ quiet: true });
  }
  return BUNDLE_DIR;
}

export function ensureMacOsRuntimeBinary(): string {
  if (process.platform !== 'darwin') return 'bun';
  ensureMacOsAppBundle();
  return RUNTIME_BIN;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildMacOsBundle({ open: process.argv.includes('--open') });
}
