/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { chmodSync, copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMacOsBundle } from './macos-app.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(HERE, '..');
const REPO_ROOT = resolve(APP_ROOT, '../..');
const ASSETS = resolve(APP_ROOT, 'assets');
const APP_ID = 'com.kazumigx.yuzuos.dev';

function buildLinuxBundle(installUserEntries: boolean): string {
  const pngSrc = join(ASSETS, 'yuzu.png');
  if (!existsSync(pngSrc)) throw new Error(`Missing Linux icon asset: ${pngSrc}`);

  const outDir = resolve(APP_ROOT, 'dist/linux');
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const iconOut = join(outDir, `${APP_ID}.png`);
  copyFileSync(pngSrc, iconOut);

  const launcher = join(outDir, 'yuzuos-dev.sh');
  const devControlUrl = `http://127.0.0.1:${process.env.YUZU_DEV_CONTROL_PORT ?? '4174'}`;
  writeFileSync(
    launcher,
    `#!/usr/bin/env sh
# SPDX-License-Identifier: Apache-2.0.
cd "${REPO_ROOT}" || exit 1
if [ -z "\${YUZU_DEV_SERVER_URL:-}" ]; then
  if curl -fsS --max-time 0.4 "${devControlUrl}/__yuzu_dev/status" >/dev/null 2>&1; then
    export YUZU_DEV_SERVER_URL="${devControlUrl}"
  fi
fi
exec bun --conditions=development "${resolve(APP_ROOT, 'src/native.tsx')}" "$@"
`,
    'utf8',
  );
  chmodSync(launcher, 0o755);

  const desktopEntry = (iconValue: string): string =>
    `[Desktop Entry]
Type=Application
Version=1.0
Name=YuzuOS Dev
Comment=Standalone YuzuOS Desktop Dev Stand
Exec="${launcher}"
Icon=${iconValue}
Terminal=false
Categories=System;Development;
StartupNotify=true
StartupWMClass=${APP_ID}
`;

  const localDesktop = join(outDir, `${APP_ID}.desktop`);
  writeFileSync(localDesktop, desktopEntry(iconOut), 'utf8');
  console.log(`Built Linux desktop launcher: ${outDir} (icon: assets/yuzu.png)`);

  if (installUserEntries && process.platform === 'linux') {
    const xdgData = process.env.XDG_DATA_HOME ?? join(homedir(), '.local/share');
    const iconDir = join(xdgData, 'icons/hicolor/512x512/apps');
    const appsDir = join(xdgData, 'applications');
    mkdirSync(iconDir, { recursive: true });
    mkdirSync(appsDir, { recursive: true });
    copyFileSync(pngSrc, join(iconDir, `${APP_ID}.png`));
    writeFileSync(join(appsDir, `${APP_ID}.desktop`), desktopEntry(APP_ID), 'utf8');
    console.log(`Installed Linux .desktop entry & hicolor icon in ${xdgData}`);
  }
  return outDir;
}

function buildWindowsBundle(): string {
  const icoSrc = join(ASSETS, 'yuzu.ico');
  if (!existsSync(icoSrc)) throw new Error(`Missing Windows icon asset: ${icoSrc}`);

  const outDir = resolve(APP_ROOT, 'dist/windows');
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const icoOut = join(outDir, 'yuzu.ico');
  copyFileSync(icoSrc, icoOut);

  const cmdLauncher = join(outDir, 'YuzuOS Dev.cmd');
  writeFileSync(
    cmdLauncher,
    `@echo off\r\nsetlocal\r\ncd /d "${REPO_ROOT}"\r\nbun --conditions=development "${resolve(APP_ROOT, 'src/native.tsx')}" %*\r\n`,
    'utf8',
  );

  const shortcutScript = join(outDir, 'create-shortcut.ps1');
  writeFileSync(
    shortcutScript,
    `# SPDX-License-Identifier: Apache-2.0.
param(
  [string]$Destination = (Join-Path ([Environment]::GetFolderPath('Desktop')) 'YuzuOS Dev.lnk')
)
$wsh = New-Object -ComObject WScript.Shell
$shortcut = $wsh.CreateShortcut($Destination)
$shortcut.TargetPath = (Join-Path $PSScriptRoot 'YuzuOS Dev.cmd')
$shortcut.WorkingDirectory = "${REPO_ROOT.replaceAll('"', '`"')}"
$shortcut.IconLocation = (Join-Path $PSScriptRoot 'yuzu.ico') + ',0'
$shortcut.Description = 'YuzuOS Desktop Dev Stand'
$shortcut.Save()
Write-Host "Created Windows shortcut with yuzu.ico at $Destination"
`,
    'utf8',
  );
  console.log(`Built Windows launcher bundle: ${outDir} (icon: assets/yuzu.ico)`);
  return outDir;
}

function main(): void {
  const args = new Set(process.argv.slice(2));
  const targetAll = args.has('--all');
  const install = args.has('--install');
  const open = args.has('--open');

  if (
    targetAll ||
    args.has('--macos') ||
    (!args.has('--linux') && !args.has('--windows') && process.platform === 'darwin')
  ) {
    buildMacOsBundle({ open });
  }
  if (
    targetAll ||
    args.has('--linux') ||
    (!args.has('--macos') && !args.has('--windows') && process.platform === 'linux')
  ) {
    buildLinuxBundle(install);
  }
  if (
    targetAll ||
    args.has('--windows') ||
    (!args.has('--macos') && !args.has('--linux') && process.platform === 'win32')
  ) {
    buildWindowsBundle();
  }
}

main();
