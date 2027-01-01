/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createNativeAppHost } from '@kgx/app/native';
import { createTestRoot } from '@kgx/react/testing';
import { connectShell, LocalFiles } from '@kgx/yuzu-host/node';
import { readBundle } from '@kgx/yuzu-registry/node';
import { runAlone } from '../../src/host/alone.js';
import { SOCKET, TOKEN, WAIT } from '../../src/host/names.js';
import { runBundle } from '../../src/host/run.js';
import { aloneFile } from '../../src/apps/folders.js';
import { openStore } from '../../src/services/store.js';

/** `yuzu-host` with windows that nobody sees. It writes what happens to it into a file. */
const [folder = '', ...words] = process.argv.slice(2);
const waits = words[0] === WAIT;
const files = waits ? words.slice(1) : words;
const { [SOCKET]: path = '', [TOKEN]: token = '', YUZU_LOG = '' } = process.env;
const log = (event: string, more: object = {}): void =>
  appendFileSync(YUZU_LOG, `${JSON.stringify({ event, pid: process.pid, ...more })}\n`);

// A test that was stopped takes its programs with it.
const parent = process.ppid;
setInterval(() => process.ppid === parent || process.exit(1), 1000).unref();

const bundle = await readBundle(folder);
const { id } = bundle.manifest;
const report = (message: string): void => log('report', { app: id, message });
const { env } = process;
// As the real one: without a shell the program runs alone.
const alone =
  path === ''
    ? await runAlone({
        manifest: bundle.manifest,
        files: words,
        store: openStore(aloneFile(env, id), report),
        env,
        report,
        folder: join(dirname(YUZU_LOG), 'lock'),
      })
    : undefined;
if (alone === null) process.exit(0);
const link = alone?.link ?? (await connectShell({ path, token, report }));
log('begun', { app: id, waits });
const leave = new AbortController();
process.once('SIGTERM', () => leave.abort());
let count = 0;
await runBundle({
  bundle,
  files: alone?.files ?? files,
  waits,
  alone: alone !== undefined,
  link,
  fs: new LocalFiles({ home: process.env.HOME ?? folder, report }),
  openWindow: ({ width = 800, height = 600, title }) => {
    const { renderer, render, unmount } = createTestRoot({ width, height });
    const listeners = new Set<() => void>();
    count += 1;
    const number = count;
    const picture = `${YUZU_LOG}.${process.pid}${number === 1 ? '' : `.${number}`}.png`;
    let shown = false;
    return {
      renderer: Object.assign(renderer, { isWindowActive: () => shown }),
      render: (node) => {
        render(node);
        if (shown) return;
        shown = true;
        renderer.captureScreenshot(picture);
        log('shown', { app: id, title, files, rss: process.memoryUsage.rss() });
      },
      focus: () => log('focus', { app: id }),
      close: () => {
        // What it came to in the meantime.
        renderer.captureScreenshot(picture);
        unmount();
        for (const listener of listeners) listener();
        listeners.clear();
      },
      onClose: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  },
  base: ({ renderer }) => createNativeAppHost({ renderer, appId: id }),
  leave: leave.signal,
  report,
});
log('closed', { app: id });
link.close();
await alone?.stop();
process.exit(0);
