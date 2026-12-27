/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ICON_APPEARANCES, renderLayeredIcon } from '@kgx/icons';
import { KgxUiProvider } from '@kgx/ui';
import { mizu } from '@kgx/theme-mizu';
import {
  buildFontStacks,
  DEFAULT_FONT_ROLES,
  DesktopShell,
  readWishes,
  WISHES,
} from '../src/index.js';
import { createDiskTrash } from '../src/mocks/trash.js';
import { createMockFiles, createMockSystem, createPageFontsHost } from '../src/mocks/index.js';
import {
  APP_ART,
  FontsApp,
  FontsSession,
  LayeredIcons,
  parseFontMetadata,
} from '../src/programs/index.js';

const STUDIO_FONTS = resolve(import.meta.dirname, '../../../../apps/studio/public/fonts');

describe('YuzuOS typography & bundled fonts', () => {
  it('uses Inter, JetBrains Mono, multi-script fallbacks, and Yuzu Color Emoji by default (no IBM)', () => {
    expect(DEFAULT_FONT_ROLES).toEqual({
      ui: 'Inter',
      mono: 'JetBrains Mono',
      emoji: 'Yuzu Color Emoji',
    });
    const stacks = buildFontStacks(DEFAULT_FONT_ROLES);
    expect(stacks.sans).toContain('Inter');
    expect(stacks.sans).toContain('"Noto Sans Arabic"');
    expect(stacks.sans).toContain('"Noto Sans JP"');
    expect(stacks.sans).toContain('"Yuzu Color Emoji"');
    expect(stacks.sans.toLowerCase()).not.toContain('ibm');
    expect(stacks.mono).toContain('"JetBrains Mono"');
    expect(stacks.emoji).toContain('"Yuzu Color Emoji"');

    const custom = buildFontStacks({
      ui: 'Nunito',
      mono: 'Fira Code',
      emoji: 'Apple Color Emoji',
    });
    expect(custom.sans.startsWith('Nunito,')).toBe(true);
    expect(custom.mono.startsWith('"Fira Code",')).toBe(true);
    expect(custom.emoji?.startsWith('"Apple Color Emoji",')).toBe(true);
  });

  it('persists and validates font roles in Wishes', () => {
    expect(WISHES.fonts).toEqual(DEFAULT_FONT_ROLES);
    const parsed = readWishes({ fonts: { ui: 'Manrope', emoji: 'Apple Color Emoji' } });
    expect(parsed.fonts).toEqual({
      ui: 'Manrope',
      mono: 'JetBrains Mono',
      emoji: 'Apple Color Emoji',
    });
  });

  it('parses real assembled YuzuColorEmoji.ttf and Inter TTF OpenType metadata', () => {
    const emojiBytes = new Uint8Array(readFileSync(resolve(STUDIO_FONTS, 'YuzuColorEmoji.ttf')));
    const emojiMeta = parseFontMetadata(emojiBytes, 'YuzuColorEmoji.ttf');
    expect(emojiMeta.family).toBe('Yuzu Color Emoji');
    expect(emojiMeta.postScriptName).toBe('YuzuColorEmoji');
    expect(emojiMeta.isColorEmoji).toBe(true);
    expect(emojiMeta.tables).toContain('CBDT');
    expect(emojiMeta.tables).toContain('sbix');
    expect(emojiMeta.tables).toContain('GSUB');

    const interBytes = new Uint8Array(readFileSync(resolve(STUDIO_FONTS, 'inter-400.ttf')));
    const interMeta = parseFontMetadata(interBytes, 'inter-400.ttf');
    expect(interMeta.family).toBe('Inter');
    expect(interMeta.isColorEmoji).toBe(false);
  });

  it('installs custom emoji fonts, switches active roles, and renders FontsApp views cleanly', async () => {
    const onRolesChange = vi.fn();
    const host = createPageFontsHost({ onRolesChange });
    const session = new FontsSession(host);

    const emojiBytes = new Uint8Array(readFileSync(resolve(STUDIO_FONTS, 'YuzuColorEmoji.ttf')));
    const installed = await host.installFile({
      name: 'Apple Color Emoji.ttc',
      bytes: emojiBytes,
      asEmoji: true,
    });
    expect(installed.isEmoji).toBe(true);
    await host.setRole('emoji', installed.family);
    expect(onRolesChange).toHaveBeenCalledWith(
      expect.objectContaining({ emoji: installed.family }),
    );

    const gridHtml = renderToStaticMarkup(
      <KgxUiProvider design={mizu} mode="dark">
        <FontsApp window={{ width: 960, height: 640 }} session={session} />
      </KgxUiProvider>,
    );
    expect(gridHtml).toContain('All Fonts');
    expect(gridHtml).toContain('Inter');
    expect(gridHtml).toContain('Yuzu Color Emoji');

    session.setSection('emoji');
    const emojiHtml = renderToStaticMarkup(
      <KgxUiProvider design={mizu} mode="dark">
        <FontsApp window={{ width: 960, height: 640 }} session={session} />
      </KgxUiProvider>,
    );
    expect(emojiHtml).toContain('System Emoji Font');
    expect(emojiHtml).toContain('Emoji Picker Preview');

    await host.resetDefaults();
    expect(host.state().roles).toEqual(DEFAULT_FONT_ROLES);
    await host.uninstall(installed.id);
    expect(host.state().families.some((f) => f.id === installed.id)).toBe(false);
  });
});

describe('macOS Trash, Dock icons & multi-window commands', () => {
  it('provides icons for fonts, trash-empty, and trash-full in every appearance with shaped glass on Trash', () => {
    const fontsArt = APP_ART.fonts;
    expect(fontsArt, 'fonts art missing').toBeDefined();
    const fontSvgs = ICON_APPEARANCES.map(({ value: appearance }) =>
      renderLayeredIcon(fontsArt!, { appearance, dark: false }),
    );
    expect(new Set(fontSvgs).size).toBe(fontSvgs.length);

    const icons = new LayeredIcons();
    for (const id of ['trash-empty', 'trash-full'] as const) {
      const pictures = ICON_APPEARANCES.map(({ value: appearance }) =>
        icons.get(id, { appearance, tint: 'blue', dark: false }),
      );
      for (const pic of pictures) {
        if (!pic) throw new Error(`missing trash icon for ${id}`);
        expect(
          pic.src.startsWith('data:image/png;base64,') ||
            (pic.src.startsWith('data:image/svg+xml,') &&
              pic.src.includes('data%3Aimage%2Fpng%3Bbase64%2C')),
        ).toBe(true);
        expect(pic.glass).toBe(true);
        expect(pic.rim).toBe(false);
        expect(pic.glassShape?.id).toBe('yuzu.trash-glass.v1');
        expect(pic.glassShape?.maskSrc).toContain('data:image/svg+xml,');
        expect(pic.glassShape?.wgsl).toContain('fn shade(input: ShaderInput)');
      }
      // default, dark, clear, and tinted each produce distinct visual assets.
      expect(new Set(pictures.map((p) => p?.src)).size).toBe(4);
      // default and dark stay untinted PNGs; tinted applies SVG color-matrix + tinted glass plate.
      expect(pictures[0]?.src.startsWith('data:image/png;base64,')).toBe(true);
      expect(pictures[1]?.src.startsWith('data:image/png;base64,')).toBe(true);
      expect(pictures[1]?.glassShape?.tintColor).toBeUndefined();
      expect(pictures[3]?.src.startsWith('data:image/svg+xml,')).toBe(true);
      expect(pictures[3]?.src).toContain('feColorMatrix');
      expect(pictures[3]?.glassShape?.tintColor).toBeDefined();
      expect(pictures[3]?.glassShape?.tintOpacity).toBeGreaterThan(0.5);

      // Wallpaper wash tints Clear Dark (with separate lighter paper filter when full), not Dark.
      const darkWashed = icons.get(id, {
        appearance: 'dark',
        tint: 'automatic',
        dark: true,
        wash: '#834020',
      });
      expect(darkWashed?.src.startsWith('data:image/png;base64,')).toBe(true);
      expect(darkWashed?.glassShape?.tintColor).toBeUndefined();

      const clearWashed = icons.get(id, {
        appearance: 'clear',
        tint: 'automatic',
        dark: true,
        wash: '#834020',
      });
      expect(clearWashed?.src.startsWith('data:image/svg+xml,')).toBe(true);
      expect(clearWashed?.src).toContain('feColorMatrix');
      expect(clearWashed?.glassShape?.tintColor).toBeDefined();
      expect(clearWashed?.glassShape?.tintOpacity).toBeGreaterThan(0.25);
      if (id === 'trash-full') {
        expect(clearWashed?.src).toContain('id%3D%22b%22');
        expect(clearWashed?.src).toContain('id%3D%22p%22');
      }
    }
    const emptyPic = icons.get('trash-empty', {
      appearance: 'default',
      tint: 'automatic',
      dark: false,
    });
    const fullPic = icons.get('trash-full', {
      appearance: 'default',
      tint: 'automatic',
      dark: false,
    });
    expect(emptyPic?.src).not.toBe(fullPic?.src);
  });

  it('tracks Trash empty/full state reactively on drop and emptyTrash in simulator disk', async () => {
    const opened: string[] = [];
    const { port, stop } = createDiskTrash(createMockFiles(), (id) => opened.push(id));
    await Promise.resolve();
    expect(port.state().count).toBe(0);

    port.open();
    expect(opened).toEqual(['Trash']);

    await port.drop?.(['Documents/Letter.txt']);
    expect(port.state().count).toBe(1);

    await port.empty();
    expect(port.state().count).toBe(0);
    stop();
  });

  it('supports macOS multi-window new-window command and system emoji-picker toggle', () => {
    vi.useFakeTimers();
    const system = createMockSystem({ content: () => null, startMs: 0 });
    const shell = new DesktopShell(
      system.ports,
      [
        {
          id: 'main',
          frame: { x: 0, y: 0, width: 1280, height: 800 },
          insets: { top: 30, bottom: 90, left: 0, right: 0 },
          scale: 1,
        },
      ],
      {},
    );
    const stop = shell.start();
    shell.open('notes');
    vi.advanceTimersByTime(10);
    expect(
      Object.values(shell.state().desktop.windows).filter((w) => w.app === 'notes'),
    ).toHaveLength(1);

    // Cmd+N opens a second independent window for the front app.
    shell.command('new-window');
    vi.advanceTimersByTime(10);
    expect(
      Object.values(shell.state().desktop.windows).filter((w) => w.app === 'notes'),
    ).toHaveLength(2);

    // Ctrl+Cmd+Space toggles the system Emoji & Symbols picker.
    expect(shell.state().emojiPicker).toBe(false);
    shell.command('emoji-picker');
    expect(shell.state().emojiPicker).toBe(true);
    shell.command('emoji-picker');
    expect(shell.state().emojiPicker).toBe(false);

    stop();
    vi.useRealTimers();
  });
});
