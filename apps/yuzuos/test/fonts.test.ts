/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_FONT_ROLES } from '@kgx/desktop';
import {
  buildEmojiFontConf,
  buildSystemFontsConf,
  createLinuxFontsHost,
  yuzuFontsDirs,
} from '../src/services/fonts.js';

const STUDIO_FONTS = resolve(import.meta.dirname, '../../studio/public/fonts');

describe('Linux Fontconfig font & emoji service', () => {
  it('generates valid Fontconfig XML for system fonts and custom emoji overrides', () => {
    const sysXml = buildSystemFontsConf(DEFAULT_FONT_ROLES);
    expect(sysXml).toContain('<family>sans-serif</family>');
    expect(sysXml).toContain('<family>Inter</family>');
    expect(sysXml).toContain('<family>Noto Sans Arabic</family>');
    expect(sysXml).toContain('<family>Noto Sans JP</family>');
    expect(sysXml).toContain('<family>JetBrains Mono</family>');
    expect(sysXml).toContain('<family>Yuzu Color Emoji</family>');

    const defaultEmojiXml = buildEmojiFontConf('Yuzu Color Emoji');
    expect(defaultEmojiXml).toContain('<family>Yuzu Color Emoji</family>');
    expect(defaultEmojiXml).toContain('binding="strong"');

    const appleEmojiXml = buildEmojiFontConf('Apple Color Emoji');
    expect(appleEmojiXml).toContain('<string>Apple Color Emoji</string>');
    expect(appleEmojiXml).toContain('<family>Yuzu Color Emoji</family>');
  });

  it('installs user fonts and updates Fontconfig files in XDG directories', async () => {
    const root = await mkdtemp(join(tmpdir(), 'yuzuos-fonts-test-'));
    try {
      const env = {
        HOME: root,
        XDG_DATA_HOME: join(root, 'data'),
        XDG_CONFIG_HOME: join(root, 'config'),
      };
      let stored: string | null = null;
      const host = createLinuxFontsHost({
        env,
        assetsDir: join(root, 'empty-assets'),
        refreshCache: async () => undefined,
        scanSystem: async () => [],
        store: {
          load: () => stored,
          save: (v) => {
            stored = v;
          },
        },
        report: () => undefined,
      });

      const sampleBytes = new Uint8Array(await readFile(resolve(STUDIO_FONTS, 'inter-400.ttf')));
      const installed = await host.installFile({
        name: 'CustomFont.ttf',
        bytes: sampleBytes,
      });
      const { userDir, confDir } = yuzuFontsDirs(env);
      expect(installed.path).toBe(join(userDir, 'CustomFont.ttf'));
      expect((await readFile(installed.path!)).byteLength).toBe(sampleBytes.byteLength);

      await host.setRole('emoji', 'Apple Color Emoji');
      const emojiConf = await readFile(join(confDir, '65-yuzuos-emoji.conf'), 'utf8');
      expect(emojiConf).toContain('<string>Apple Color Emoji</string>');

      await host.uninstall(installed.id);
      expect(host.state().families.some((f) => f.id === installed.id)).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
