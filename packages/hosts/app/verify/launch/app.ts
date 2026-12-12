/* SPDX-License-Identifier: Apache-2.0. */
import { existsSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KazumiGXRenderer } from '@kgx/native';
import { createNativeAppHost } from '@kgx/app/native';
import type { LaunchRequest } from '@kgx/app';

declare const KGX_PROBE_ROOT: string;
declare const KGX_PROBE_SCHEME: string;
declare const KGX_PROBE_APP_ID: string;

const requests: LaunchRequest[] = [];
function record(extra: Record<string, unknown> = {}) {
  const temporary = join(KGX_PROBE_ROOT, 'state.tmp');
  writeFileSync(temporary, JSON.stringify({ pid: process.pid, requests, ...extra }));
  renameSync(temporary, join(KGX_PROBE_ROOT, 'state.json'));
}
function fail(error: unknown) {
  record({ error: String(error) });
  process.exit(1);
}
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);

const renderer = new KazumiGXRenderer();
renderer.init({ title: 'KazumiGX launch probe', width: 320, height: 180, focus: false });
const host = createNativeAppHost({
  renderer,
  appId: KGX_PROBE_APP_ID,
  schemes: [KGX_PROBE_SCHEME],
  launch: { argv: [], cwd: KGX_PROBE_ROOT },
});
if (!host.launch.support.supported) throw new Error(host.launch.support.reason);
record({ ready: true });
// Real startup work can postpone subscribing. Early native events must still reach this listener.
setTimeout(() => {
  host.launch.onOpen((request) => {
    requests.push(request);
    record();
  });
}, 100);
let closing = false;
const frames = setInterval(() => {
  try {
    renderer.tick();
    if (!closing && existsSync(join(KGX_PROBE_ROOT, 'stop'))) {
      closing = true;
      clearInterval(frames);
      host.dispose().then(() => {
        record({ closed: true });
        process.exit(0);
      }, fail);
    }
  } catch (error) {
    fail(error);
  }
}, 8);
