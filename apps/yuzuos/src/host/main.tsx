/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { openDesktopHaptics } from '@kgx/haptics/desktop';
import { createNativeAppHost } from '@kgx/app/native';
import * as desktop from '@kgx/platform-desktop';
import { openWindow } from '@kgx/react';
import { missingFs, type FsService } from '@kgx/yuzu-host';
import { connectShell, LocalFiles } from '@kgx/yuzu-host/node';
import type { Manifest } from '@kgx/yuzu-registry';
import { dataFolders, readBundle } from '@kgx/yuzu-registry/node';
import { aloneFile, configFolder, userPlaces } from '../apps/folders.js';
import { offerAudioContext } from '../services/audio/web.js';
import { createYuzuKeyringEntry } from '../services/access/keyring.js';
import { openStore } from '../services/store.js';
import { runAlone } from './alone.js';
import { bundleAround } from './place.js';
import { SOCKET, TOKEN, WAIT } from './names.js';
import { runBundle } from './run.js';

const given = process.argv.slice(2);
const around = bundleAround(process.execPath);
const [folder, ...words] = around === undefined ? given : [around, ...given];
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
  // Protect the compositor (`yuzuos-shell`) from Linux OOM-kills and prevent orphan background
  // apps (e.g. `Files.app --wait`) from surviving a shell crash/restart.
  if (process.platform === 'linux' && path !== undefined) {
    try {
      writeFileSync('/proc/self/oom_score_adj', '300\n');
    } catch {
      // Non-fatal if restricted by container/LSM.
    }
    try {
      const bunFfi = 'bun:ffi';
      const ffi = (await import(bunFfi)) as {
        dlopen: (lib: string, symbols: Record<string, unknown>) => {
          symbols: { prctl: (opt: number, arg2: number, a3: number, a4: number, a5: number) => number };
        };
      };
      const libc = ffi.dlopen('libc.so.6', {
        prctl: { args: ['i32', 'u64', 'u64', 'u64', 'u64'], returns: 'i32' },
      });
      // PR_SET_PDEATHSIG (1) -> SIGTERM (15)
      libc.symbols.prctl(1, 15, 0, 0, 0);
    } catch {
      // Non-Bun runtime or missing libc symbol.
    }
  }
  const bundle = await readBundle(folder);
  const { id } = bundle.manifest;
  name = id;
  offerAudioContext(report);
  if ((path === undefined) !== (token === undefined))
    throw new Error('The shell of YuzuOS starts a program with its socket and a token.');
  const { env } = process;
  const alone =
    path === undefined || token === undefined
      ? await runAlone({
          manifest: bundle.manifest,
          files: words,
          store: openStore(aloneFile(env, id), report),
          env,
          report,
        })
      : undefined;
  if (alone === null) return;
  const link =
    alone?.link ?? (await connectShell({ path: path ?? '', token: token ?? '', report }));
  const leave = new AbortController();
  process.once('SIGTERM', () => leave.abort());
  const haptics = await openDesktopHaptics(configFolder(env), () => !leave.signal.aborted).catch(
    () => undefined,
  );
  try {
    await runBundle({
      bundle,
      files: alone?.files ?? files,
      waits,
      alone: alone !== undefined,
      link,
      fs: await filesFor(bundle.manifest),
      openWindow: (options) => openWindow(null, options),
      base: ({ renderer }) =>
        createNativeAppHost({
          renderer,
          appId: id,
          appName: bundle.manifest.name,
          desktop,
          secrets: createYuzuKeyringEntry,
        }),
      ...(haptics ? { haptics } : {}),
      leave: leave.signal,
      report,
    });
  } finally {
    haptics?.close();
    link.close();
    await alone?.stop();
  }
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    report(error instanceof Error ? error.message : String(error));
    process.exit(1);
  },
);
