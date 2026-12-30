/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import type { IconLook } from '@kgx/desktop';
import { compositeSemanticPresentation, resolveIconTintColor } from '@kgx/icons';
import { decodePngRgba, encodePngRgba } from '@kgx/icons/node';

// Only these third-party bundles can supply an overlay. Never resolve a desktop entry as a path.
export const variants = {
  'org.mozilla.firefox': ['firefox', 'firefox-esr', 'firefox_firefox'],
  'com.tdesktop.Telegram': [
    'org.telegram.desktop',
    'telegram-desktop',
    'telegram',
    'telegramdesktop',
  ],
  'com.google.Chrome': ['google-chrome', 'google-chrome-stable'],
  'com.spotify.client': ['spotify', 'spotify_spotify'],
  'org.m0k.transmission': ['transmission', 'transmission-gtk', 'com.transmissionbt.transmission'],
  'com.anthropic.claudefordesktop': ['claude', 'claude-desktop'],
  'com.google.antigravity': ['antigravity'],
  'com.openai.codex': ['codex'],
  'com.aone.keka': ['keka'],
  'com.criminalbird.typeface': ['typeface'],
  'com.image-line.flstudio': ['flstudio'],
  'com.kbksoftware.Native-SQLite-Manager': [],
  'com.microsoft.rdc.macos': [],
  'com.sids.DisplayBuddy': [],
  'com.superduper.superwhisper': ['superwhisper'],
  'net.domzilla.caffeine': [],
  'tech.baye.servercat': ['servercat'],
};

const bundles = new Map<string, string>();
for (const [bundle, names] of Object.entries(variants)) {
  for (const name of [bundle, ...names]) bundles.set(name.toLowerCase(), bundle);
}

/** Tells a program where the shell has them. */
export const VARIANTS = 'YUZU_ICON_VARIANTS';

/** Where they are. A program in a bundle knows it only from the shell that started it. */
export const cache = (): URL | undefined => {
  const told = process.env[VARIANTS];
  if (told) return pathToFileURL(`${told}/`);
  const here: string | undefined = import.meta.url;
  return here === undefined ? undefined : new URL('../../.cache/icons/', here);
};

export async function overlay(
  id: string,
  look: IconLook,
  root = cache(),
): Promise<Buffer | undefined> {
  const { appearance, dark, tint } = look;
  const lower = id.toLowerCase();
  const bundle = bundles.get(lower) ?? bundles.get(lower.replace(/\.desktop$/, ''));
  if (!bundle || !root) return;
  const variation =
    appearance === 'default' ? 'light' : appearance === 'dark' ? 'dark' : dark ? 'dark' : 'light';
  const bytes = await readFile(new URL(`${bundle}.${appearance}.${variation}.png`, root)).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
      return undefined;
    },
  );
  if (!bytes) return;
  if (bytes.length > 256 * 1024 || bytes.readUInt32BE(16) !== 192 || bytes.readUInt32BE(20) !== 192)
    throw new Error('Invalid icon dimensions');
  if (appearance !== 'tinted') return bytes;
  const { rgba, width, height } = decodePngRgba(bytes);
  if (variation === 'dark') {
    // Exported `tinted-808080` dark overlays carry #808080-multiplied luminance (peak <= 127),
    // which renders ~2x dimmer than native YuzuOS tinted icons unless restored to full range.
    let maxR = 0;
    for (let i = 0; i < rgba.length; i += 4) {
      const r = rgba[i] ?? 0;
      if (r > maxR) maxR = r;
    }
    if (maxR > 0 && maxR <= 140) {
      const gain = 255 / 128;
      for (let i = 0; i < rgba.length; i += 4) {
        rgba[i] = Math.min(255, Math.round((rgba[i] ?? 0) * gain));
        rgba[i + 2] = Math.min(255, Math.round((rgba[i + 2] ?? 0) * gain));
      }
    }
  }
  const result = compositeSemanticPresentation(rgba, width, height, {
    appearance,
    variation,
    tintHex: resolveIconTintColor(tint),
  });
  return encodePngRgba(result, width, height);
}
