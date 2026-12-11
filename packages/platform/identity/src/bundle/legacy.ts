/* SPDX-License-Identifier: Apache-2.0. */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { AppIdentity } from '../config/identity.js';
import { readIconSources, readIdentity } from '../config/load.js';
import { buildIcons } from '../icon/build.js';
import { windowsManifest, windowsVersion } from '../platform/windows.js';
import { writeRes } from '../resource/res.js';
import { windowsResources } from '../resource/table.js';
import {
  documentAndFolderIcons,
  executableSlug,
  writeIconLibrary,
  type IconLibrary,
} from './desktop.js';

export interface LegacyWindowsOptions {
  /** Project folder holding `kgx.json`; the current folder by default. */
  readonly project?: string;
  /** Output folder, `dist` in the project by default. */
  readonly outDir?: string;
  /** Executable file name recorded in VERSIONINFO; `<slug>.exe` by default. */
  readonly fileName?: string;
}

export interface LegacyWindowsBuild {
  readonly identity: AppIdentity;
  /** Compiled `.res` file for `KGX_LEGACY_RES`: app icon (legacy BMP depths), VERSIONINFO and manifest. */
  readonly resource: string;
  /** Resource-only icon DLL when the app has document or folder icons. */
  readonly iconLibrary?: IconLibrary;
  /** Files written, relative to the output folder. */
  readonly files: readonly string[];
  readonly warnings: readonly string[];
}

/**
 * Builds the compiled `.res` file (and optional `resources/icons.dll`) that `host-legacy` embeds
 * when `KGX_LEGACY_RES` points to `resource`. Needs no `rc.exe` or `llvm-rc`.
 */
export async function prepareLegacyWindows(
  options: LegacyWindowsOptions = {},
): Promise<LegacyWindowsBuild> {
  const project = resolve(options.project ?? '.');
  const outDir = resolve(project, options.outDir ?? 'dist');
  const identity = await readIdentity(project);
  const icons = buildIcons(await readIconSources(project, identity));
  const exe = executableSlug(identity);
  const fileName = options.fileName ?? `${exe}.exe`;
  const stem = fileName.replace(/\.[^.]+$/, '') || exe;
  const files: string[] = [];
  const warnings = [...icons.warnings];
  const { warning } = windowsVersion(identity);
  if (warning) warnings.push(warning);
  const write = async (path: string, data: string | Uint8Array) => {
    const full = join(outDir, path);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, data);
    files.push(path);
  };

  const resFile = `${stem}.res`;
  const resources = windowsResources(identity, {
    fileName,
    icons: [icons.ico],
    manifest: windowsManifest(identity),
  });
  await write(resFile, writeRes(resources));

  const extraIcons = await documentAndFolderIcons(project, identity);
  const iconLibrary = await writeIconLibrary(identity, icons.ico, extraIcons, write);
  return {
    identity,
    resource: join(outDir, resFile),
    ...(iconLibrary ? { iconLibrary } : {}),
    files,
    warnings,
  };
}
