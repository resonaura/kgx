/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir } from 'node:os';
import { createNativeAppHost } from '@kgx/app/native';
import * as desktop from '@kgx/platform-desktop';
import { openWindow } from '@kgx/react';
import { missingFs, type FsService } from '@kgx/yuzu-host';
import { connectShell, LocalFiles } from '@kgx/yuzu-host/node';
import type { Manifest } from '@kgx/yuzu-registry';
import { dataFolders, readBundle } from '@kgx/yuzu-registry/node';
import { userPlaces } from '../apps/folders.js';
import { SOCKET, TOKEN, WAIT } from './names.js';
import { runBundle } from './run.js';

const [folder, ...words] = process.argv.slice(2);
const waits = words[0] === WAIT;
const files = waits ? words.slice(1) : words;
const { [SOCKET]: path, [TOKEN]: token, HOME: home = homedir() } = process.env;
// What this program starts itself does not speak in its name.
delete process.env[TOKEN];

let name = 'yuzu-host';
const report = (message: string): void => console.error(`${name}: ${message}`);

/** The files of the person, for a program that says that it needs them. */
async function filesFor({ permissions }: Manifest): Promise<FsService> {
  const [data] = dataFolders(process.env);
  const files = new LocalFiles({
    home,
    ...(data === undefined ? {} : { data }),
    places: await userPlaces(process.env, home),
    report,
  });
  return permissions.includes('files')
    ? files
    : missingFs(files.places, 'the manifest does not ask for "files"');
}

async function main(): Promise<void> {
  if (folder === undefined) throw new Error('Usage: yuzu-host <bundle> [files…]');
  const bundle = await readBundle(folder);
  const { id } = bundle.manifest;
  name = id;
  if (path === undefined || token === undefined)
    throw new Error('Only the shell of YuzuOS can start a program: it gives it a token.');
  const link = await connectShell({ path, token, report });
  const leave = new AbortController();
  process.once('SIGTERM', () => leave.abort());
  try {
    await runBundle({
      bundle,
      files,
      waits,
      link,
      fs: await filesFor(bundle.manifest),
      openWindow: (options) => openWindow(null, options),
      base: ({ renderer }) =>
        createNativeAppHost({ renderer, appId: id, appName: bundle.manifest.name, desktop }),
      leave: leave.signal,
      report,
    });
  } finally {
    link.close();
  }
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    report(error instanceof Error ? error.message : String(error));
    process.exit(1);
  },
);
