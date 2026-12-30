/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { ProcessStat } from '@kgx/desktop/programs';
import { readOwners } from '../../src/apps/owners.js';

it('knows the program of a process by its unit or by the file that runs', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'owners-')));
  for (const folder of ['bin', 'opt', 'share/applications'])
    mkdirSync(join(root, folder), { recursive: true });
  writeFileSync(join(root, 'opt/meet'), '');
  chmodSync(join(root, 'opt/meet'), 0o755);
  symlinkSync(join(root, 'opt/meet'), join(root, 'bin/meet'));
  writeFileSync(join(root, 'bin/sh'), '');
  const entry = (name: string, exec: string): string =>
    `[Desktop Entry]\nType=Application\nName=${name}\nExec=${exec}\nIcon=${name}-icon\n`;
  const apps = join(root, 'share/applications');
  writeFileSync(join(apps, 'org.example.Meet.desktop'), entry('Meet', 'meet %U'));
  writeFileSync(join(apps, 'script.desktop'), entry('Script', 'sh -c run'));
  const owners = await readOwners({
    HOME: root,
    PATH: join(root, 'bin'),
    XDG_DATA_DIRS: join(root, 'share'),
  });
  const process = (path: string | null, app?: string): ProcessStat =>
    ({ path, windowed: false, ...(app === undefined ? {} : { app }) }) as ProcessStat;
  expect(owners.named(process(join(root, 'opt/meet'))).app).toBe('org.example.Meet');
  expect(owners.named(process(null, 'meet')).app).toBe('org.example.Meet');
  expect(owners.named(process(null, 'dbus')).app).toBe('dbus');
  // A shell runs many things.
  expect(owners.named(process(join(root, 'bin/sh'))).app).toBeUndefined();
  expect(owners.byName('org.example.Meet')?.icon).toBe('Meet-icon');
});
