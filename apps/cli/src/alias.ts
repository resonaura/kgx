/* SPDX-License-Identifier: GPL-3.0-or-later. */
import { accessSync, constants, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, resolve } from 'node:path';

function findCommand(name: string): string | undefined {
  const windows = process.platform === 'win32';
  const extensions = windows ? (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';') : [''];
  const searchPath = process.env.PATH;
  if (!searchPath) return undefined;
  for (const directory of searchPath.split(delimiter)) {
    for (const extension of extensions) {
      const candidate = resolve(
        windows ? directory.replace(/^"|"$/g, '') : directory,
        name + extension,
      );
      try {
        if (statSync(candidate).isFile()) {
          accessSync(candidate, windows ? constants.F_OK : constants.X_OK);
          return candidate;
        }
      } catch (error) {
        if (!(
          error instanceof Error &&
          'code' in error &&
          ['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(String(error.code))
        ))
          throw error;
      }
    }
  }
  return undefined;
}

export function installAlias(): string {
  const occupied = findCommand('kgx');
  if (occupied) throw new Error(`kgx is already in use at ${occupied}.`);

  const installed = findCommand('kazumigx');
  if (!installed) throw new Error('Install kazumigx on PATH before adding kgx.');

  const windows = process.platform === 'win32';
  if (windows && !installed.toLowerCase().endsWith('.cmd')) {
    throw new Error('Adding kgx on Windows requires the kazumigx.cmd package-manager shim.');
  }
  const alias = resolve(dirname(installed), windows ? 'kgx.cmd' : 'kgx');
  try {
    if (windows) writeFileSync(alias, '@echo off\r\n"%~dp0kazumigx.cmd" %*\r\n', { flag: 'wx' });
    else symlinkSync('kazumigx', alias);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
      throw new Error(`kgx is already in use at ${alias}.`);
    }
    throw error;
  }
  return alias;
}
