/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir } from 'node:os';
import { join } from 'node:path';
import { createNativeAppHost } from '@kgx/app/native';
import * as desktop from '@kgx/platform-desktop';
import { openWindow } from '@kgx/react';
import { missingFs, type FsPlaces } from '@kgx/yuzu-host';
import { connectShell } from '@kgx/yuzu-host/node';
import { readBundle } from '@kgx/yuzu-registry/node';
import { SOCKET, TOKEN } from './names.js';
import { runBundle } from './run.js';

const [folder, ...files] = process.argv.slice(2);
const { [SOCKET]: path, [TOKEN]: token, HOME: home = homedir() } = process.env;
// What this program starts itself does not speak in its name.
delete process.env[TOKEN];

let name = 'yuzu-host';
const report = (message: string): void => console.error(`${name}: ${message}`);

const places: FsPlaces = {
  home,
  desktop: join(home, 'Desktop'),
  documents: join(home, 'Documents'),
  downloads: join(home, 'Downloads'),
  music: join(home, 'Music'),
  pictures: join(home, 'Pictures'),
  videos: join(home, 'Videos'),
};

async function main(): Promise<void> {
  if (folder === undefined) throw new Error('Usage: yuzu-host <bundle> [files…]');
  const bundle = await readBundle(folder);
  const { id } = bundle.manifest;
  name = id;
  if (path === undefined || token === undefined)
    throw new Error('Only the shell of YuzuOS can start a program: it gives it a token.');
  const link = await connectShell({ path, token, report });
  // The session of the person ends: the program closes as with its button, and saves.
  let window: ReturnType<typeof openWindow> | undefined;
  process.once('SIGTERM', () => (window ? window.close() : process.exit(0)));
  try {
    await runBundle({
      bundle,
      files,
      link,
      fs: missingFs(places, 'files of this computer come to programs in bundles with K11.6'),
      openWindow: (options) => (window = openWindow(null, options)),
      base: () => {
        if (!window) throw new Error('There is no window yet.');
        const { renderer } = window;
        return createNativeAppHost({ renderer, appId: id, appName: bundle.manifest.name, desktop });
      },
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
