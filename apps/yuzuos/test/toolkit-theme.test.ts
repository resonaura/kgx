/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readWishes, splitWishesConfig, WISHES } from '@kgx/desktop';
import {
  buildGtk3Css,
  buildGtk4Css,
  buildGtkSettingsEntries,
  resolveToolkitPalette,
  TOOLKIT_WINDOW_RADIUS_PX,
} from '../src/services/toolkit/lights-css.js';
import { buildQtColorScheme } from '../src/services/toolkit/qt.js';
import { renderTrafficLightRimPng } from '../src/services/toolkit/rim.js';
import {
  mergeIniSections,
  mergeMarkedBlock,
  syncToolkitThemes,
} from '../src/services/toolkit/sync.js';

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'yuzu-toolkit-'));
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe('GTK and Qt traffic-light CSS and theme generation', () => {
  it('computes traffic-light paints from Mizu hues and wallpaper tint', () => {
    const plainLight = resolveToolkitPalette({ ...WISHES, dark: false, tintColors: false });
    const tintedDawn = resolveToolkitPalette({
      ...WISHES,
      dark: false,
      tintColors: true,
      wallpaper: 'dawn',
    });
    const darkPalette = resolveToolkitPalette({ ...WISHES, dark: true, tintColors: false });

    expect(plainLight.close.glass).toHaveLength(3);
    expect(plainLight.minimize.glass).toHaveLength(3);
    expect(plainLight.zoom.glass).toHaveLength(3);
    expect(plainLight.close.ink).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
    expect(tintedDawn.close.glass).not.toEqual(plainLight.close.glass);
    expect(darkPalette.dark).toBe(true);
  });

  it('emits exact 14px traffic lights, 9px gaps, hover glyphs, and backdrop states for GTK 3 and GTK 4', () => {
    const gtk3 = buildGtk3Css({ ...WISHES, dark: true }, '/tmp/yuzu/gtk-3.0/yuzuos-assets');
    const gtk4 = buildGtk4Css({ ...WISHES, dark: true });

    for (const css of [gtk3, gtk4]) {
      expect(css).toContain('min-width: 14px;');
      expect(css).toContain('min-height: 14px;');
      expect(css).toContain('border-radius: 9999px;');
      expect(css).toContain('opacity: 0.68;');
      expect(css).toContain('@define-color accent_bg_color');
    }

    // GTK 3 must use local file:// assets (SVG + analytical GlassRim PNG) because GTK 3 ignores data:image URLs.
    expect(gtk3).not.toContain('data:image/svg+xml,');
    expect(gtk3).not.toContain('data:image/png;base64,');
    expect(gtk3).toContain('url("file:///tmp/yuzu/gtk-3.0/yuzuos-assets/rim.png")');
    expect(gtk3).toContain('url("file:///tmp/yuzu/gtk-3.0/yuzuos-assets/close.svg")');
    expect(gtk3).toContain('url("file:///tmp/yuzu/gtk-3.0/yuzuos-assets/minimize-hover.svg")');
    expect(gtk3).toContain('url("file:///tmp/yuzu/gtk-3.0/yuzuos-assets/restore-hover.svg")');
    expect(gtk3).toContain('url("file:///tmp/yuzu/gtk-3.0/yuzuos-assets/inactive.svg")');
    expect(gtk3).toContain(`border-radius: ${TOOLKIT_WINDOW_RADIUS_PX}px;`);
    expect(gtk3).toContain('margin: 0 9px 0 0;');
    expect(gtk3).toContain('headerbar .left:hover button.titlebutton.close');
    expect(gtk3).toContain('headerbar .left:backdrop:hover button.titlebutton.close');
    expect(gtk3).toContain('window.maximized headerbar .left:hover button.titlebutton.maximize');

    // GTK 4 layers the exact @kgx/ir GlassRim PNG over SVG circles with no fake stroke ring.
    expect(gtk4).toContain('data:image/png;base64,');
    expect(gtk4).not.toContain(encodeURIComponent('stroke="rgba(255,255,255,0.22)"'));
    expect(gtk4).toContain(`border-radius: ${TOOLKIT_WINDOW_RADIUS_PX}px;`);
    expect(gtk4).toContain(encodeURIComponent('rgba(160, 160, 165, 0.55)'));
    expect(gtk4).toContain(encodeURIComponent('<circle cx="7" cy="7" r="7"'));
    expect(gtk4).toContain('data:image/svg+xml,');
    expect(gtk4).toContain(encodeURIComponent('M3.2 6.1H10.8V7.9H3.2Z'));
    expect(gtk4).toContain(encodeURIComponent('M4 4H9L4 9ZM10 10H5L10 5Z'));
    expect(gtk4).toContain(encodeURIComponent('M4 8H8V4ZM10 6H6V10Z'));
    expect(gtk4).toContain('border-spacing: 9px;');
    expect(gtk4).toContain('windowcontrols:hover > button.close');
    expect(gtk4).toContain('windowcontrols:backdrop:hover > button.close');
    expect(gtk4).toContain('window.maximized windowcontrols:hover > button.maximize');

    // High-contrast mode omits the GlassRim layer just like native KgxGlassRim.
    const hcGtk4 = buildGtk4Css({ ...WISHES, dark: true, contrast: 1 });
    expect(hcGtk4).not.toContain('data:image/png;base64,');
    expect(renderTrafficLightRimPng(true).subarray(0, 8)).toEqual(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    );
  });

  it('sets left-aligned traffic-light button layout and dark preference in GTK settings.ini', () => {
    const darkEntries = buildGtkSettingsEntries({
      ...WISHES,
      dark: true,
      fonts: { ui: 'Inter', mono: 'JetBrains Mono', emoji: 'Yuzu Color Emoji' },
    });
    expect(darkEntries['gtk-decoration-layout']).toBe('close,minimize,maximize:');
    expect(darkEntries['gtk-application-prefer-dark-theme']).toBe('1');
    expect(darkEntries['gtk-font-name']).toBe('Inter 10');

    const lightEntries = buildGtkSettingsEntries({ ...WISHES, dark: false });
    expect(lightEntries['gtk-application-prefer-dark-theme']).toBe('0');
  });

  it('generates a Qt color scheme with active, disabled, and inactive palettes', () => {
    const scheme = buildQtColorScheme({ ...WISHES, dark: true });
    expect(scheme).toContain('[ColorScheme]');
    expect(scheme).toContain('active_colors=');
    expect(scheme).toContain('disabled_colors=');
    expect(scheme).toContain('inactive_colors=');
  });

  it('preserves user CSS and INI keys when merging marked blocks and syncing to disk', async () => {
    const mergedCss = mergeMarkedBlock(
      '/* user top */\n.custom { color: red; }\n\n/* yuzuos:begin */\nold\n/* yuzuos:end */\n\n/* user bottom */\n',
      '/* yuzuos:begin */',
      '/* yuzuos:end */',
      'new-body',
    );
    expect(mergedCss).toContain('.custom { color: red; }');
    expect(mergedCss).toContain('/* yuzuos:begin */\nnew-body\n/* yuzuos:end */');
    expect(mergedCss).toContain('/* user bottom */');
    expect(mergedCss).not.toContain('\nold\n');

    const mergedIni = mergeIniSections(
      '[Settings]\ngtk-theme-name=MyTheme\ngtk-decoration-layout=menu:close\n\n[Other]\nkeep=1\n',
      {
        Settings: {
          'gtk-decoration-layout': 'close,minimize,maximize:',
          'gtk-font-name': 'Inter 10',
        },
      },
    );
    expect(mergedIni).toContain('gtk-theme-name=MyTheme');
    expect(mergedIni).toContain('gtk-decoration-layout=close,minimize,maximize:');
    expect(mergedIni).toContain('gtk-font-name=Inter 10');
    expect(mergedIni).toContain('[Other]\nkeep=1');

    const configHome = join(root, 'config');
    await mkdir(join(configHome, 'gtk-4.0'), { recursive: true });
    await writeFile(
      join(configHome, 'gtk-4.0/gtk.css'),
      '/* user rule */\nbutton.mine { opacity: 1; }\n',
    );
    await writeFile(join(configHome, 'gtk-4.0/settings.ini'), '[Settings]\ngtk-cursor-blink=0\n');

    const report = vi.fn();
    await syncToolkitThemes(
      { ...WISHES, dark: true, accent: 'Blue' },
      { HOME: root, XDG_CONFIG_HOME: configHome },
      report,
    );
    expect(report).not.toHaveBeenCalled();

    const gtk4Css = await readFile(join(configHome, 'gtk-4.0/gtk.css'), 'utf8');
    expect(gtk4Css).toContain('button.mine { opacity: 1; }');
    expect(gtk4Css).toContain('/* yuzuos:begin */');
    expect(gtk4Css).toContain('windowcontrols > button.close');

    const gtk4Ini = await readFile(join(configHome, 'gtk-4.0/settings.ini'), 'utf8');
    expect(gtk4Ini).toContain('gtk-cursor-blink=0');
    expect(gtk4Ini).toContain('gtk-decoration-layout=close,minimize,maximize:');

    const gtk3Css = await readFile(join(configHome, 'gtk-3.0/gtk.css'), 'utf8');
    expect(gtk3Css).toContain('headerbar button.titlebutton.close');
    expect(gtk3Css).not.toContain('data:image/svg+xml,');
    const gtk3CloseSvg = await readFile(
      join(configHome, 'gtk-3.0/yuzuos-assets/close.svg'),
      'utf8',
    );
    expect(gtk3CloseSvg).toContain('<circle cx="7" cy="7" r="7"');
    const gtk3RimPng = await readFile(join(configHome, 'gtk-3.0/yuzuos-assets/rim.png'));
    expect(gtk3RimPng.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

    const qt6Conf = await readFile(join(configHome, 'qt6ct/qt6ct.conf'), 'utf8');
    expect(qt6Conf).toContain('custom_palette=true');
    expect(qt6Conf).toContain('yuzuos.conf');
  });

  it('syncs Firefox userChrome.css and user.js into existing profiles without clobbering user rules', async () => {
    const ffRoot = join(root, '.mozilla/firefox');
    const profileDir = join(ffRoot, 'abc123.default-release');
    await mkdir(join(profileDir, 'chrome'), { recursive: true });
    await writeFile(
      join(ffRoot, 'profiles.ini'),
      '[Profile0]\nName=default-release\nIsRelative=1\nPath=abc123.default-release\n',
    );
    await writeFile(
      join(profileDir, 'chrome/userChrome.css'),
      '/* user custom */\n#urlbar { border-radius: 8px; }\n',
    );
    await writeFile(join(profileDir, 'user.js'), 'user_pref("browser.startup.page", 3);\n');

    const report = vi.fn();
    await syncToolkitThemes(
      { ...WISHES, dark: true, accent: 'Blue' },
      { HOME: root, XDG_CONFIG_HOME: join(root, 'config') },
      report,
    );
    expect(report).not.toHaveBeenCalled();

    const userChrome = await readFile(join(profileDir, 'chrome/userChrome.css'), 'utf8');
    expect(userChrome).toContain('#urlbar { border-radius: 8px; }');
    expect(userChrome).toContain('.titlebar-buttonbox-container');
    expect(userChrome).toContain('order: -1 !important;');
    expect(userChrome).toContain('.titlebar-close');
    expect(userChrome).toContain('.titlebar-spacer[type="pre-tabs"]');
    expect(userChrome).toContain('data:image/png;base64,');
    expect(userChrome).not.toContain(encodeURIComponent('stroke="rgba(255,255,255,0.22)"'));

    const userJs = await readFile(join(profileDir, 'user.js'), 'utf8');
    expect(userJs).toContain('user_pref("browser.startup.page", 3);');
    expect(userJs).toContain(
      'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);',
    );
  });

  it('persists windowDecorations preference in Wishes and split config', () => {
    expect(WISHES.windowDecorations).toBe('automatic');
    const parsed = readWishes({ windowDecorations: 'system' });
    expect(parsed.windowDecorations).toBe('system');
    expect(readWishes({ windowDecorations: 'bogus' }).windowDecorations).toBe('automatic');
    expect(splitWishesConfig(parsed).appearance.windowDecorations).toBe('system');
  });
});
