/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  chmod,
  copyFile,
  constants,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderLayeredIcon } from '@kgx/icons';
import { APP_ART } from '@kgx/desktop/programs';
import { parseManifest, type Manifest } from '@kgx/yuzu-registry';
import { rolldown } from 'rolldown';
import { icnsOf } from './icns.js';
import { buildMaps } from './maps.js';
import { hostPlace } from '../src/host/place.js';
import { SHARED } from '../src/host/shared.js';

export interface BuildOptions {
  /** The folder of the program: `Yuzu.toml` and `main.tsx`. */
  readonly source: string;
  /** Where `Name.app` goes. One that is there is replaced as a whole. */
  readonly out: string;
  /** The host of `buildHost`, for a bundle that runs where there is none. */
  readonly host?: string;
}

/** What programs bring along besides their code, by the name of their folder. */
const EXTRAS: Readonly<Record<string, { readonly from: string; readonly to: string }>> = {
  clock: { from: '../../studio/public/sounds/alarms', to: 'Sounds' },
};

/** The programs that show maps. Each brings the library, as a bundle stands on its own. */
const WITH_MAPS: readonly string[] = ['maps', 'locator', 'weather'];

const xml = (text: string): string =>
  text.replace(/[&<>"']/g, (sign) => `&#${sign.codePointAt(0) ?? 0};`);

/** What other systems read of a bundle. */
const plist = ({ id, name, version }: Manifest, icon: boolean): string => {
  const keys = {
    CFBundleExecutable: 'launch',
    ...(icon ? { CFBundleIconFile: 'AppIcon' } : {}),
    CFBundleIdentifier: id,
    CFBundleInfoDictionaryVersion: '6.0',
    CFBundleName: name,
    CFBundlePackageType: 'APPL',
    CFBundleShortVersionString: version,
    CFBundleVersion: version,
  };
  const lines = Object.entries(keys).map(
    ([key, value]) => `  <key>${key}</key>\n  <string>${xml(value)}</string>`,
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<plist version="1.0">',
    '<dict>',
    ...lines,
    '</dict>',
    '</plist>',
    '',
  ].join('\n');
};

const LAUNCH = `#!/bin/sh
# Runs this bundle with the host that it brings, or with that of the system.
here=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd) || exit 1
own="$here/Contents/Frameworks/$(uname -s)-$(uname -m)/yuzu-host"
[ -x "$own" ] && exec "$own" "$@"
exec yuzu-host "$here" "$@"
`;

async function compile(source: string, file: string): Promise<void> {
  const build = await rolldown({
    input: join(source, 'main.tsx'),
    external: [...SHARED],
    platform: 'node',
    treeshake: true,
    resolve: { conditionNames: ['development', 'import', 'module', 'default'] },
    transform: {
      jsx: { runtime: 'automatic', development: false },
      // A bundle is one file that may lie anywhere: nothing is found from where a module was.
      define: { 'import.meta.url': 'undefined' },
    },
    onLog: (level, log, tell) => {
      // A module that is not found is left as it is with only a warning, and fails at the start.
      if (log.code === 'UNRESOLVED_IMPORT') throw new Error(log.message);
      tell(level, log);
    },
  });
  try {
    await build.write({
      file,
      format: 'cjs',
      exports: 'named',
      sourcemap: true,
      codeSplitting: false,
    });
  } finally {
    await build.close();
  }
}

async function copyFolder(sourceDir: string, targetDir: string): Promise<void> {
  const entries = await readdir(sourceDir, { withFileTypes: true }).catch(() => null);
  if (!entries || entries.length === 0) return;
  await mkdir(targetDir, { recursive: true });
  for (const entry of entries) {
    const src = join(sourceDir, entry.name);
    const dst = join(targetDir, entry.name);
    const info = await lstat(src).catch(() => null);
    if (!info || info.isSymbolicLink()) continue;
    if (info.isDirectory()) {
      await copyFolder(src, dst);
    } else if (info.isFile()) {
      await copyFile(src, dst);
    }
  }
}

/** Builds the bundle of one program beside its place and moves it there once it is whole. */
export async function buildBundle({ source, out, host }: BuildOptions): Promise<string> {
  const text = await readFile(join(source, 'Yuzu.toml'), 'utf8');
  const manifest = parseManifest(text);
  await mkdir(out, { recursive: true });
  const work = await mkdtemp(join(out, '.build-'));
  const whole = host !== undefined;
  const goal = join(out, `${manifest.name}.app`);
  try {
    const contents = join(work, 'Contents');
    const resources = join(contents, 'Resources');
    await mkdir(join(resources, 'app'), { recursive: true });
    await mkdir(join(contents, 'Linux'));
    await compile(source, join(resources, manifest.main));
    await writeFile(join(resources, 'Yuzu.toml'), text);
    const art = APP_ART[manifest.id.split('.').at(-1) ?? ''];
    if (manifest.icon !== undefined) {
      if (!art) throw new Error(`There is no icon for ${manifest.id}.`);
      const look = { appearance: 'default', tint: 'automatic', dark: false } as const;
      const svg = renderLayeredIcon(art, look);
      await writeFile(join(resources, manifest.icon), svg);
      if (whole) await writeFile(join(resources, 'AppIcon.icns'), await icnsOf(svg));
    }
    await writeFile(
      join(contents, 'Info.plist'),
      plist(manifest, whole && manifest.icon !== undefined),
    );
    await writeFile(join(contents, 'Linux/launch'), LAUNCH);
    await chmod(join(contents, 'Linux/launch'), 0o755);
    await copyFolder(join(source, 'Widgets'), join(contents, 'Widgets'));
    const extra = EXTRAS[manifest.id.split('.').at(-1) ?? ''];
    if (extra)
      await copyFolder(
        fileURLToPath(new URL(extra.from, import.meta.url)),
        join(resources, extra.to),
      );
    if (WITH_MAPS.includes(manifest.id.split('.').at(-1) ?? ''))
      await buildMaps(join(resources, 'maps'));
    if (host !== undefined) {
      const place = join(work, hostPlace());
      await mkdir(dirname(place), { recursive: true });
      // Where the disk can, the bundles share one copy.
      await copyFile(host, place, constants.COPYFILE_FICLONE);
      await chmod(place, 0o755);
    }
    await rm(goal, { recursive: true, force: true });
    await rename(work, goal);
    await chmod(goal, 0o755);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  return goal;
}

/** Builds every program in a folder of programs, one after another. */
export async function buildAll(sources: string, out: string): Promise<readonly string[]> {
  const made: string[] = [];
  for (const entry of (await readdir(sources, { withFileTypes: true })).filter((item) =>
    item.isDirectory(),
  )) {
    made.push(await buildBundle({ source: join(sources, entry.name), out }));
  }
  return made;
}
