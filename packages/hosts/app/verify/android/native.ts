/* SPDX-License-Identifier: Apache-2.0. */
import { readFile, realpath } from 'node:fs/promises';
import { join, dirname, sep } from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';

const root = process.argv[2];
if (!root) throw new Error('Pass the artifact directory of a running Android probe.');
if (!process.env.JAVA_HOME || !process.env.ANDROID_HOME)
  throw new Error('Set JAVA_HOME to JDK 17 and ANDROID_HOME to a task-owned Android SDK.');
const config: unknown = JSON.parse(await readFile(join(root, 'control.json'), 'utf8'));
if (!config || typeof config !== 'object') throw new Error('Missing Android probe configuration.');
const project: unknown = Reflect.get(config, 'project');
const port: unknown = Reflect.get(config, 'metroPort');
if (typeof project !== 'string' || !Number.isInteger(port) || typeof port !== 'number')
  throw new Error('Invalid Android probe project or Metro port.');
if (!(await realpath(project)).startsWith((await realpath(root)) + sep))
  throw new Error('The generated project must be inside the artifact directory.');
if (!(await realpath(process.env.ANDROID_HOME)).startsWith((await realpath(root)) + sep))
  throw new Error(
    'Use a task-owned SDK inside the artifact directory; Gradle may install build tools.',
  );
const require = createRequire(import.meta.url);
const cli = join(dirname(require.resolve('expo/package.json')), 'bin', 'cli');
async function run(command: string, args: string[], cwd: string) {
  const child = spawn(command, args, {
    cwd,
    stdio: 'inherit',
    env: {
      ...process.env,
      CI: '1',
      ANDROID_SDK_ROOT: process.env.ANDROID_HOME,
      GRADLE_USER_HOME: join(await realpath(root), 'gradle'),
    },
  });
  const code = await new Promise<number>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 1));
  });
  if (code) throw new Error(`${command} exited with code ${code}.`);
}
await run(
  process.execPath,
  [
    cli,
    'prebuild',
    project,
    '--platform',
    'android',
    '--no-install',
    '--skip-dependency-update',
    'react,react-native',
  ],
  project,
);
const gradle = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const args = [
  'app:assembleDebug',
  '--console=plain',
  '--max-workers=2',
  '-PreactNativeArchitectures=arm64-v8a',
  `-PreactNativeDevServerPort=${port}`,
];
await run(
  process.platform === 'win32' ? gradle : 'nice',
  process.platform === 'win32' ? args : ['-n', '10', gradle, ...args],
  join(project, 'android'),
);
console.log(`APK: ${join(project, 'android/app/build/outputs/apk/debug/app-debug.apk')}`);
