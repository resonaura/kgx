/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { iconColor, ramp, renderLayeredIcon, type IconHue } from '@kgx/icons';
import type { IconPicture } from '@kgx/shell';
import type { AppsPort, IconLook } from '../../../core/ports.js';
import type { ShortcutsPort } from '../../../core/shortcuts.js';
import { GLYPHS } from '../glyphs.js';
import type { Hue, Shortcut } from '../library/types.js';

const MARK = 'shortcut:';
/** The name that a shortcut has among the programs: it lies in the dock as one of them. */
export const appOfShortcut = (id: string): string => MARK + id;
export const shortcutOfApp = (app: string): string | null =>
  app.startsWith(MARK) ? app.slice(MARK.length) : null;

const PLATES: Readonly<Record<Hue, IconHue>> = {
  red: 'red',
  rose: 'pink',
  orange: 'orange',
  amber: 'orange',
  yellow: 'yellow',
  green: 'green',
  teal: 'mint',
  cyan: 'cyan',
  blue: 'blue',
  violet: 'purple',
  gray: 'graphite',
};
const PAPER = '#ffffff';
const INK = '#2b2411';

function picture({ glyph, hue }: Pick<Shortcut, 'glyph' | 'hue'>, look: IconLook): IconPicture {
  const glass = look.appearance === 'clear' || look.appearance === 'tinted';
  const bright = hue === 'yellow' || hue === 'amber';
  const plate = renderLayeredIcon(
    { ground: { light: ramp(PLATES[hue], 0.12, -0.1) }, groups: [] },
    { ...look, glass, rim: false },
  );
  const { color, opacity } = iconColor(
    { light: bright ? INK : PAPER, dark: ramp(PLATES[hue], 0.3, 0.1), tintable: 1 },
    look,
  );
  const sign = `<g transform="translate(200 200) scale(26)" color="${color}" opacity="${opacity}">${GLYPHS[glyph].body}</g></svg>`;
  return {
    src: `data:image/svg+xml,${encodeURIComponent(plate.replace(/<\/svg>\s*$/, sign))}`,
    glass,
    rim: true,
  };
}

/** The programs, and among them the shortcuts that the person has put into the dock. */
export function withShortcuts(apps: AppsPort, shortcuts: ShortcutsPort): AppsPort {
  const pictures = new Map<string, IconPicture>();
  let last: {
    readonly state: ReturnType<AppsPort['state']>;
    readonly shortcuts: readonly Shortcut[];
    readonly all: ReturnType<AppsPort['state']>;
  } | null = null;
  const find = (app: string): Shortcut | undefined => {
    const id = shortcutOfApp(app);
    return id === null
      ? undefined
      : shortcuts.state().library.shortcuts.find((one) => one.id === id);
  };
  const run = (app: string, files?: readonly string[]): boolean => {
    const id = shortcutOfApp(app);
    if (id !== null) shortcuts.run(id, files ? { files } : {});
    return id !== null;
  };
  const { open } = apps;
  return {
    ...apps,
    state: () => {
      const state = apps.state();
      const { shortcuts: all } = shortcuts.state().library;
      if (last?.state === state && last.shortcuts === all) return last.all;
      const docked = all.filter(({ dock }) => dock);
      const made =
        docked.length === 0
          ? state
          : {
              ...state,
              installed: [
                ...state.installed,
                ...docked.map(({ id, name }) => ({ id: appOfShortcut(id), name })),
              ],
            };
      last = { state, shortcuts: all, all: made };
      return made;
    },
    subscribe: (listener) => {
      const stops = [apps.subscribe(listener), shortcuts.subscribe(listener)];
      return () => {
        for (const stop of stops) stop();
      };
    },
    launch: (app) => {
      if (!run(app)) apps.launch(app);
    },
    ...(open
      ? {
          open: (app, what) => {
            if (!run(app, what)) open(app, what);
          },
        }
      : {}),
    icon: (app, look) => {
      const shortcut = find(app);
      if (!shortcut) return apps.icon(app, look);
      const { glyph, hue } = shortcut;
      const key = [glyph, hue, look.appearance, look.tint, look.dark, look.wash].join('/');
      const known = pictures.get(key) ?? picture(shortcut, look);
      pictures.set(key, known);
      return known;
    },
    progress: (app) => {
      const id = shortcutOfApp(app);
      return id === null ? apps.progress?.(app) : shortcuts.state().running.get(id);
    },
  };
}

/** The same system with shortcuts in it. */
export const joinShortcuts = <Ports extends { readonly apps: AppsPort }>(
  ports: Ports,
  shortcuts: ShortcutsPort,
) => ({ ...ports, apps: withShortcuts(ports.apps, shortcuts), shortcuts });
