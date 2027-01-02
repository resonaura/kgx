/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { encodePngRgba, decodePngRgba } from '@kgx/icons/node';
import { overlay } from '../src/apps/variants.js';

it('selects only known bundles, keeps clear alpha and applies the selected accent to a tintable layer', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'yuzu-layers-'));
  const root = pathToFileURL(dir + '/');
  const clear = { appearance: 'clear', tint: 'red', dark: false } as const;
  try {
    const layer = encodePngRgba(new Uint8Array(192 * 192 * 4), 192, 192);
    await writeFile(join(dir, 'org.mozilla.firefox.clear.light.png'), layer);
    await writeFile(join(dir, 'com.tdesktop.Telegram.clear.light.png'), layer);
    await writeFile(join(dir, 'com.tdesktop.Telegram.default.light.png'), layer);
    await writeFile(join(dir, 'com.google.Chrome.tinted.light.png'), layer);
    const clearFirefox = await overlay('FireFox.desktop', clear, root);
    if (!clearFirefox) throw new Error('Missing clear firefox layer');
    const clearPx = decodePngRgba(clearFirefox).rgba;
    const clearCenter = 4 * (96 * 192 + 96);
    expect(clearPx[3]).toBe(0);
    expect(clearPx[clearCenter + 3]).toBeGreaterThan(20);
    expect(clearPx[clearCenter + 3]).toBeLessThan(120);
    expect(await overlay('org.telegram.desktop', clear, root)).toEqual(clearFirefox);
    expect(await overlay('org.telegram.desktop.desktop', clear, root)).toEqual(clearFirefox);
    expect(
      await overlay(
        'org.telegram.desktop',
        { appearance: 'default', tint: 'blue', dark: false },
        root,
      ),
    ).toEqual(layer);
    expect(await overlay('org.mozilla.firefox', { ...clear, dark: true }, root)).toBeUndefined();
    for (const id of ['../firefox', 'com.apple.Safari', 'com.kazumigx.yuzuos.files', 'unknown']) {
      expect(await overlay(id, clear, root)).toBeUndefined();
    }
    const image = await overlay(
      'google-chrome-stable.desktop',
      { ...clear, appearance: 'tinted' },
      root,
    );
    if (!image) throw new Error('Missing tintable layer');
    const { rgba } = decodePngRgba(image);
    const center = 4 * (96 * 192 + 96);
    expect(rgba[center]).toBeGreaterThan(rgba[center + 2] ?? 255);
    expect(rgba[center + 3]).toBe(255);
    expect(rgba[3]).toBe(0);

    // Dark `tinted-808080` overlays peak near 127 and must be restored to full accent luminance.
    const darkRaw = new Uint8Array(192 * 192 * 4);
    for (let i = 0; i < darkRaw.length; i += 4) {
      darkRaw[i] = darkRaw[i + 2] = 106;
      darkRaw[i + 1] = 255;
      darkRaw[i + 3] = 255;
    }
    await writeFile(
      join(dir, 'org.mozilla.firefox.tinted.dark.png'),
      encodePngRgba(darkRaw, 192, 192),
    );
    const darkImage = await overlay(
      'firefox',
      { appearance: 'tinted', tint: 'blue', dark: true },
      root,
    );
    if (!darkImage) throw new Error('Missing dark tintable layer');
    const darkPx = decodePngRgba(darkImage).rgba;
    expect(darkPx[center + 2] ?? 0).toBeGreaterThan(170);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
