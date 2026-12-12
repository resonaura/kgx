/* SPDX-License-Identifier: Apache-2.0. */
import { mkdir, writeFile, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const [root, image] = process.argv.slice(2);
if (!root || !image)
  throw new Error(
    'Pass a task-owned artifact directory and an installed arm64 system-image directory.',
  );
const imagePath = await realpath(image);
await realpath(join(imagePath, 'system.img'));
const avdHome = resolve(root, 'avd');
const avd = join(avdHome, 'kgx-mobile.avd');
// No owner AVD is selected or copied. Refuse to overwrite an earlier probe's configuration.
await mkdir(avd, { recursive: true, mode: 0o700 });
await writeFile(
  join(avd, 'config.ini'),
  [
    'AvdId=kgx-mobile',
    'avd.ini.displayname=KazumiGX mobile verification',
    'abi.type=arm64-v8a',
    'hw.cpu.arch=arm64',
    'hw.cpu.ncore=2',
    'hw.ramSize=2048',
    'hw.lcd.width=720',
    'hw.lcd.height=1280',
    'hw.lcd.density=320',
    'hw.gpu.enabled=yes',
    'hw.keyboard=yes',
    'disk.dataPartition.size=2G',
    `image.sysdir.1=${imagePath}/`,
    '',
  ].join('\n'),
  { flag: 'wx', mode: 0o600 },
);
await writeFile(join(avdHome, 'kgx-mobile.ini'), `avd.ini.encoding=UTF-8\npath=${avd}\n`, {
  flag: 'wx',
  mode: 0o600,
});
console.log(`ANDROID_AVD_HOME=${avdHome}`);
