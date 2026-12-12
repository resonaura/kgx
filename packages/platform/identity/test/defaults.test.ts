/* SPDX-License-Identifier: Apache-2.0. */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { expoConfig, parseIdentity, readIconSources, prepareDesktop } from '../src/index.js';

const brand = new URL('../../../../assets/brand/', import.meta.url);
it('uses the supplied brand files in a project without an icon or assets directory', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kgx-default-icon-'));
  try {
    const json = { name: 'Default icon', id: 'dev.kgx.default-icon' };
    const identity = parseIdentity(json);
    const sources = await readIconSources(dir, identity);
    for (const format of ['png', 'ico', 'icns'] as const)
      expect(sources[format]).toEqual(
        new Uint8Array(await readFile(new URL(`kgx.${format}`, brand))),
      );
    const expo = expoConfig(identity);
    expect(await readFile(expo.icon)).toEqual(await readFile(new URL('kgx.png', brand)));
    await writeFile(join(dir, 'kgx.json'), JSON.stringify(json));
    const desktop = await prepareDesktop({ project: dir, platform: 'darwin' });
    expect(
      await readFile(join(dir, 'dist/Default icon.app/Contents/Resources/AppIcon.icns')),
    ).toEqual(await readFile(new URL('kgx.icns', brand)));
    expect(desktop.files).toContain('Default icon.app/Contents/Info.plist');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('preserves explicit custom icons and reports a missing custom file instead of using the brand', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kgx-custom-icon-'));
  try {
    const identity = parseIdentity({ name: 'Custom', id: 'dev.kgx.custom', icon: 'custom.png' });
    await expect(readIconSources(dir, identity)).rejects.toThrow('icon file custom.png is missing');
    await writeFile(join(dir, 'custom.png'), 'user-supplied bytes');
    const sources = await readIconSources(dir, identity);
    expect(Buffer.from(sources.png).toString()).toBe('user-supplied bytes');
    expect(sources.ico).toBeUndefined();
    expect(sources.icns).toBeUndefined();
    expect(expoConfig(identity).icon).toBe('custom.png');
    expect(expoConfig(identity, 'platform.png').icon).toBe('platform.png');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
