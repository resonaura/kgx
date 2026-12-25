/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { appendFileSync } from 'node:fs';
import { createNativeAppHost } from '@kgx/app/native';
import { createTestRoot } from '@kgx/react/testing';
import { missingFs } from '@kgx/yuzu-host';
import { connectShell } from '@kgx/yuzu-host/node';
import { readBundle } from '@kgx/yuzu-registry/node';
import { SOCKET, TOKEN } from '../../src/host/names.js';
import { runBundle } from '../../src/host/run.js';

/** `yuzu-host` with a window that nobody sees. It writes what happens to it into a file. */
const [folder = '', ...files] = process.argv.slice(2);
const { [SOCKET]: path = '', [TOKEN]: token = '', YUZU_LOG = '' } = process.env;
const log = (event: string, more: object = {}): void =>
  appendFileSync(YUZU_LOG, `${JSON.stringify({ event, pid: process.pid, ...more })}\n`);

const bundle = await readBundle(folder);
const { id } = bundle.manifest;
const report = (message: string): void => log('report', { app: id, message });
const link = await connectShell({ path, token, report });
const { width, height } = bundle.manifest.window;
const { renderer, render, unmount } = createTestRoot({ width, height });
const at = `${folder}/none`;
const places = {
  home: at,
  desktop: at,
  documents: at,
  downloads: at,
  music: at,
  pictures: at,
  videos: at,
};
try {
  await runBundle({
    bundle,
    files,
    link,
    fs: missingFs(places, 'a test'),
    openWindow: () => {
      const listeners = new Set<() => void>();
      return {
        render: (node) => {
          render(node);
          renderer.captureScreenshot(`${YUZU_LOG}.${process.pid}.png`);
          log('shown', { app: id, files, rss: process.memoryUsage.rss() });
        },
        focus: () => log('focus', { app: id }),
        close: () => {
          for (const listener of listeners) listener();
          listeners.clear();
        },
        onClose: (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      };
    },
    base: () => createNativeAppHost({ renderer, appId: id }),
    report,
  });
  log('closed', { app: id });
} finally {
  unmount();
  link.close();
}
process.exit(0);
