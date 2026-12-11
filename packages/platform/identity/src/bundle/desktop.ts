/* SPDX-License-Identifier: Apache-2.0. */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { slug, type AppIdentity, type DocumentType } from '../config/identity.js';
import { readIconFile, readIconSources, readIdentity } from '../config/load.js';
import { LINUX_SIZES, buildIcons, type IconSet } from '../icon/build.js';
import { appStream, desktopEntry, mimeIconName, mimeInfo } from '../platform/linux.js';
import { infoPlist } from '../platform/macos.js';
import { bunWindowsOptions, windowsVersion } from '../platform/windows.js';
import { writeResourceDll } from '../resource/pe.js';
import { windowsResources } from '../resource/table.js';

export type DesktopPlatform = 'darwin' | 'win32' | 'linux';

export interface DesktopOptions {
  /** Project folder holding `kgx.json`; the current folder by default. */
  readonly project?: string;
  /** Output folder, `dist` in the project by default. */
  readonly outDir?: string;
  /** Platform the executable is for; this machine's by default. */
  readonly platform?: DesktopPlatform;
}

/** Resource-only Windows DLL holding the app, document and folder icons, and each group id. */
export interface IconLibrary {
  readonly file: string;
  readonly ids: ReadonlyMap<string, number>;
}

export interface DesktopBuild {
  readonly identity: AppIdentity;
  /** Where the compiler writes the executable. */
  readonly executable: string;
  /** Bun's `compile.windows` options when building for Windows. */
  readonly windows?: ReturnType<typeof bunWindowsOptions>;
  /**
   * On Windows, when the app has document or folder icons: the resource-only DLL holding every
   * icon, relative to the output folder, and each icon's group id (`app`, `document-<ext>`,
   * `folder-<name>`), which a registration names as `icons.dll,-<id>`.
   */
  readonly iconLibrary?: IconLibrary;
  /** Files written around the executable, relative to the output folder. */
  readonly files: readonly string[];
  readonly warnings: readonly string[];
}

/** A file or folder name: no path separators or characters Windows refuses. */
const fileName = (name: string) => name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'App';

/**
 * Writes everything a desktop app needs around its executable, before the compiler writes the
 * executable itself: a `.app` bundle on macOS, an install tree (`bin`, `share`) on Linux, and on
 * Windows the icon and version resource for Bun to embed plus a resource-only DLL with the icons
 * of documents and folders.
 */
export async function prepareDesktop(options: DesktopOptions = {}): Promise<DesktopBuild> {
  const project = resolve(options.project ?? '.');
  const outDir = resolve(project, options.outDir ?? 'dist');
  const platform = options.platform ?? hostPlatform();
  const identity = await readIdentity(project);
  const icons = buildIcons(await readIconSources(project, identity));
  const exe = executableSlug(identity);
  const files: string[] = [];
  const warnings = [...icons.warnings];
  const write = async (path: string, data: string | Uint8Array) => {
    const full = join(outDir, path);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, data);
    files.push(path);
  };
  const extraIcons = await documentAndFolderIcons(project, identity);

  if (platform === 'darwin') {
    const contents = `${fileName(identity.name)}.app/Contents`;
    const documentIcons = new Map<DocumentType, string>();
    for (const { name, doc, set } of extraIcons) {
      await write(`${contents}/Resources/${name}.icns`, set.icns);
      if (doc) documentIcons.set(doc, `${name}.icns`);
    }
    await write(`${contents}/Resources/AppIcon.icns`, icons.icns);
    await write(
      `${contents}/Info.plist`,
      infoPlist(identity, { executable: exe, appIcon: 'AppIcon.icns', documentIcons }),
    );
    await write(`${contents}/PkgInfo`, 'APPL????');
    return { identity, executable: join(outDir, contents, 'MacOS', exe), files, warnings };
  }

  if (platform === 'win32') {
    const { warning } = windowsVersion(identity);
    if (warning) warnings.push(warning);
    const cache = join(project, 'node_modules', '.cache', 'kgx');
    await mkdir(cache, { recursive: true });
    const appIcon = join(cache, 'app.ico');
    await writeFile(appIcon, icons.ico);
    const iconLibrary = await writeIconLibrary(identity, icons.ico, extraIcons, write);
    return {
      identity,
      executable: join(outDir, `${exe}.exe`),
      windows: bunWindowsOptions(identity, appIcon),
      ...(iconLibrary ? { iconLibrary } : {}),
      files,
      warnings,
    };
  }

  const share = 'share';
  await write(`${share}/applications/${identity.id}.desktop`, desktopEntry(identity, exe));
  await write(`${share}/metainfo/${identity.id}.metainfo.xml`, appStream(identity));
  const mime = mimeInfo(identity);
  if (mime) await write(`${share}/mime/packages/${identity.id}.xml`, mime);
  for (const size of LINUX_SIZES) {
    const png = icons.linux.get(size);
    if (png) await write(`${share}/icons/hicolor/${size}x${size}/apps/${identity.id}.png`, png);
  }
  for (const { name, doc, set } of extraIcons) {
    for (const size of LINUX_SIZES) {
      const png = set.linux.get(size);
      if (!png) continue;
      await write(
        doc && !doc.package
          ? `${share}/icons/hicolor/${size}x${size}/mimetypes/${mimeIconName(doc)}.png`
          : `${share}/${exe}/icons/${size}/${name}.png`,
        png,
      );
    }
  }
  return { identity, executable: join(outDir, 'bin', exe), files, warnings };
}

function hostPlatform(): DesktopPlatform {
  if (process.platform === 'darwin' || process.platform === 'win32') return process.platform;
  return 'linux';
}

/** Default executable stem derived from `shortName` or the last segment of `id`. */
export function executableSlug(identity: AppIdentity): string {
  return slug(identity.shortName) || slug(identity.id.split('.').at(-1) ?? '') || 'app';
}

export interface ExtraIcon {
  readonly name: string;
  readonly doc?: DocumentType;
  readonly set: IconSet;
}

/** Icon sets for document types with their own icon and for folder icons. */
export async function documentAndFolderIcons(
  project: string,
  identity: AppIdentity,
): Promise<ExtraIcon[]> {
  const out: ExtraIcon[] = [];
  for (const doc of identity.documents) {
    if (!doc.icon) continue;
    const png = await readIconFile(project, doc.icon);
    out.push({
      name: `document-${slug(doc.extensions[0] ?? doc.name)}`,
      doc,
      set: buildIcons({ png }),
    });
  }
  for (const folder of identity.folders) {
    const png = await readIconFile(project, folder.icon);
    out.push({ name: `folder-${slug(folder.name)}`, set: buildIcons({ png }) });
  }
  return out;
}

/** Writes `resources/icons.dll` when an app has document or folder icons; returns undefined otherwise. */
export async function writeIconLibrary(
  identity: AppIdentity,
  appIco: Uint8Array,
  extraIcons: readonly ExtraIcon[],
  write: (path: string, data: string | Uint8Array) => Promise<void>,
): Promise<IconLibrary | undefined> {
  if (!extraIcons.length) return undefined;
  const file = 'resources/icons.dll';
  const groups = [
    { name: 'app', ico: appIco },
    ...extraIcons.map((x) => ({ name: x.name, ico: x.set.ico })),
  ];
  const { parts } = windowsVersion(identity);
  const resources = windowsResources(identity, {
    fileName: 'icons.dll',
    icons: groups.map((group) => group.ico),
  });
  await write(file, writeResourceDll(resources, { imageVersion: [parts[0], parts[1]] }));
  return { file, ids: new Map(groups.map((group, i) => [group.name, i + 1])) };
}
