/* SPDX-License-Identifier: Apache-2.0. */
import { mkdtemp, mkdir, readFile, writeFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { parseIdentity, readIconSources } from '@kgx/identity';
import type { LaunchRequest } from '../../src/port/lifecycle.js';

if (process.platform !== 'darwin') throw new Error('Packaged launch verification requires macOS.');
const directory = await realpath(await mkdtemp(join(tmpdir(), 'kgx-launch-bundle-')));
console.log(`Launch probe artifacts: ${directory}`);
const suffix = randomUUID().replaceAll('-', '');
const appId = `dev.kgx.launchprobe.${suffix}`;
const scheme = `kgx-probe-${suffix}`;
const packageRoot = resolve(import.meta.dirname, '../..');
// This probe was not resolved inside /private/var/folders, although registration returned 0.
// A visible task-owned directory is removed after unregistering this one app.
const installation = await mkdtemp(join(packageRoot, 'launch-probe-'));
const bundle = join(installation, 'Launch.app');
const executable = join(bundle, 'Contents/MacOS/probe');
const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${appId}</string>
<key>CFBundleName</key><string>KazumiGX launch probe</string>
<key>CFBundleIconFile</key><string>AppIcon.icns</string>
<key>CFBundleExecutable</key><string>probe</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSUIElement</key><true/>
<key>CFBundleURLTypes</key><array><dict>
<key>CFBundleTypeRole</key><string>Editor</string>
<key>CFBundleURLName</key><string>${appId}</string>
<key>CFBundleURLSchemes</key><array><string>${scheme}</string></array>
</dict></array>
<key>CFBundleDocumentTypes</key><array><dict>
<key>CFBundleTypeName</key><string>KazumiGX launch probe</string>
<key>CFBundleTypeRole</key><string>Viewer</string>
<key>CFBundleTypeExtensions</key><array><string>kgxprobe${suffix}</string></array>
</dict></array>
</dict></plist>
`;
const register =
  '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
interface State {
  readonly pid: number;
  readonly requests: readonly LaunchRequest[];
  readonly closed?: boolean;
}
let latest: State | undefined;
async function state(): Promise<State | undefined> {
  let source;
  try {
    source = await readFile(join(directory, 'state.json'), 'utf8');
  } catch (error) {
    if (error instanceof Error && Reflect.get(error, 'code') === 'ENOENT') return;
    throw error;
  }
  const value: unknown = JSON.parse(source);
  if (!value || typeof value !== 'object') throw new Error('Invalid packaged probe state.');
  const pid: unknown = Reflect.get(value, 'pid');
  const requests: unknown = Reflect.get(value, 'requests');
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0 || !Array.isArray(requests))
    throw new Error('Invalid packaged probe PID or requests.');
  const closed: unknown = Reflect.get(value, 'closed');
  const parsed = requests.map((request: unknown): LaunchRequest => {
    if (!request || typeof request !== 'object') throw new Error('Invalid launch request.');
    const kind: unknown = Reflect.get(request, 'kind');
    const url: unknown = Reflect.get(request, 'url');
    const path: unknown = Reflect.get(request, 'path');
    if (kind === 'url' && typeof url === 'string') return { kind, url };
    if (kind === 'file' && typeof path === 'string') return { kind, path };
    throw new Error('Invalid launch request fields.');
  });
  latest = { pid, requests: parsed, closed: closed === true };
  const error: unknown = Reflect.get(value, 'error');
  if (error !== undefined) throw new Error(`Packaged probe failed: ${String(error)}`);
  return latest;
}
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error instanceof Error && Reflect.get(error, 'code') === 'ESRCH') return false;
    throw error;
  }
}
async function waitForExit(pid: number): Promise<boolean> {
  for (let tries = 0; tries < 60 && alive(pid); tries += 1)
    await new Promise((resolve) => setTimeout(resolve, 50));
  return !alive(pid);
}
async function wait(until: (value: State) => boolean, label: string): Promise<State> {
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    const value = await state();
    if (value && until(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`${label} did not happen; inspect ${directory}.`);
}
let registered = false;
let failure: { error: unknown } | undefined;
try {
  await mkdir(join(bundle, 'Contents/MacOS'), { recursive: true });
  const icons = await readIconSources(
    directory,
    parseIdentity({ name: 'Launch probe', id: appId }),
  );
  if (!icons.icns) throw new Error('The default brand ICNS is unavailable.');
  await mkdir(join(bundle, 'Contents/Resources'));
  await writeFile(join(bundle, 'Contents/Resources/AppIcon.icns'), icons.icns);
  await writeFile(join(bundle, 'Contents/Info.plist'), plist);
  execFileSync('bun', ['verify/launch/build.ts', executable, directory, appId, scheme], {
    cwd: packageRoot,
    stdio: 'inherit',
  });
  execFileSync('/usr/bin/plutil', ['-lint', join(bundle, 'Contents/Info.plist')], {
    stdio: 'inherit',
  });
  execFileSync(register, ['-f', bundle]);
  registered = true;
  const cold = `${scheme}://cold/one?from=launchservices`;
  execFileSync('/usr/bin/open', [
    '-g',
    '-j',
    '--stdout',
    join(directory, 'app.log'),
    '--stderr',
    join(directory, 'app.log'),
    cold,
  ]);
  const first = await wait((value) => value.requests.length >= 1, 'Cold-start URL');
  if (JSON.stringify(first.requests) !== JSON.stringify([{ kind: 'url', url: cold }]))
    throw new Error('Cold-start URL changed or duplicated.');
  const warm = `${scheme}://warm/two`;
  execFileSync('/usr/bin/open', ['-g', '-j', warm]);
  const file = join(directory, `picked file.kgxprobe${suffix}`);
  await writeFile(file, 'task-owned document');
  execFileSync('/usr/bin/open', ['-g', '-j', '-a', bundle, file]);
  const later = await wait((value) => value.requests.length >= 3, 'Warm URL and file');
  if (
    later.pid !== first.pid ||
    JSON.stringify(later.requests) !==
      JSON.stringify([
        { kind: 'url', url: cold },
        { kind: 'url', url: warm },
        { kind: 'file', path: file },
      ])
  )
    throw new Error('Warm requests changed process, order or file decoding.');
  await writeFile(join(directory, 'stop'), 'stop');
  await wait((value) => value.closed === true, 'Probe teardown');
  if (!(await waitForExit(first.pid))) throw new Error('The packaged probe did not exit.');
  await rm(join(directory, 'stop'));
  await rm(join(directory, 'state.json'));
  execFileSync('/usr/bin/open', ['-g', '-j', '-a', bundle, file]);
  const coldFile = await wait((value) => value.requests.length >= 1, 'Cold-start file');
  if (
    coldFile.pid === first.pid ||
    JSON.stringify(coldFile.requests) !== JSON.stringify([{ kind: 'file', path: file }])
  )
    throw new Error('Cold-start file was lost, changed or duplicated.');
  await writeFile(join(directory, 'stop'), 'stop');
  await wait((value) => value.closed === true, 'Cold-file probe teardown');
  if (!(await waitForExit(coldFile.pid))) throw new Error('The cold-file probe did not exit.');
  await writeFile(
    join(directory, 'verification.json'),
    JSON.stringify(
      {
        checks: ['cold URL', 'warm URL', 'warm file', 'cold file', 'same process', 'teardown'],
        appId,
        scheme,
        requests: later.requests,
        coldFile: coldFile.requests,
      },
      null,
      2,
    ),
  );
} catch (error) {
  failure = { error };
}
// Attempt every cleanup in order, preserving the original failure and cleanup errors together.
const cleanupErrors: unknown[] = [];
for (const cleanup of [
  async () => {
    await writeFile(join(directory, 'stop'), 'stop');
  },
  async () => {
    if (!latest || (await waitForExit(latest.pid))) return;
    const command = execFileSync('ps', ['-p', String(latest.pid), '-o', 'comm='], {
      encoding: 'utf8',
    }).trim();
    if (command !== executable) throw new Error('Refusing to stop an unexpected probe process.');
    process.kill(latest.pid, 'SIGTERM');
    if (!(await waitForExit(latest.pid))) throw new Error('The task-owned probe did not stop.');
  },
  () => {
    if (registered) execFileSync(register, ['-u', bundle]);
  },
  () => rm(installation, { recursive: true, force: true }),
]) {
  try {
    await cleanup();
  } catch (error) {
    cleanupErrors.push(error);
  }
}
if (cleanupErrors.length)
  throw new AggregateError(
    failure ? [failure.error, ...cleanupErrors] : cleanupErrors,
    'Packaged launch probe cleanup failed.',
  );
if (failure) throw failure.error;
console.log('PASS: packaged AppKit cold/warm URLs and files, same process and teardown');
