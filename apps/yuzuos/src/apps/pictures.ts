/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { IconLook } from '@kgx/desktop';
import { LayeredIcons } from '@kgx/desktop/programs';
import type { AppIcons } from '@kgx/icons/node';
import type { ShellIcon } from '@kgx/shell';
import { programOf } from '../programs/names.js';
import type { IconThemes } from './theme.js';
import { overlay } from './variants.js';

export interface PicturesOptions {
  readonly icons: Pick<AppIcons, 'icon'>;
  readonly themes: Pick<IconThemes, 'find'>;
  /** A picture is there that was not before. */
  readonly onChange: () => void;
  readonly report: (message: string) => void;
}

/** The icons of all programs in the look that the person has chosen. */
export class Pictures {
  private readonly own = new LayeredIcons();
  private readonly made = new Map<string, string | null>();

  constructor(private readonly options: PicturesOptions) {}

  /** `icon` is what the desktop entry says, a name or a path. Nothing while it is being drawn. */
  get(id: string, icon: string | undefined, look: IconLook): ShellIcon | undefined {
    // Our own programs come in layers, which show the time and the day as well.
    const drawn = this.own.get(programOf(id) ?? id, look);
    if (drawn && (programOf(id) !== undefined || icon === undefined)) return drawn;
    const iconName =
      icon ?? (programOf(id) === undefined && !id.startsWith('window-') ? id : undefined);
    if (iconName === undefined) return undefined;
    const key = [id, look.appearance, look.tint, look.dark].join('/');
    if (!this.made.has(key)) {
      this.made.set(key, null);
      this.draw(key, id, iconName, look).catch((error: unknown) =>
        this.options.report(`the icon of ${id}: ${String(error)}`),
      );
    }
    const src = this.made.get(key);
    if (!src) return undefined;
    // Third-party icons receive live Liquid Glass plates strictly in clear and tinted themes.
    const isGlassLook = look.appearance === 'clear' || look.appearance === 'tinted';
    return isGlassLook ? { src, glass: true } : src;
  }

  private async draw(key: string, id: string, icon: string, look: IconLook): Promise<void> {
    const { icons, themes, onChange } = this.options;
    const layer = await overlay(id, look).catch((error: unknown) => {
      this.options.report(`Local variant for ${id}: ${String(error)}`);
      return undefined;
    });
    if (layer) {
      this.made.set(key, `data:image/png;base64,${layer.toString('base64')}`);
      onChange();
      return;
    }
    const source = await themes.find(icon);
    const style = { appearance: look.appearance, tint: look.tint };
    const isGlassLook = look.appearance === 'clear' || look.appearance === 'tinted';
    const made = source
      ? await icons.icon(source, {
          style,
          dark: look.dark,
          openPlate: isGlassLook,
        })
      : null;
    if (!made) return;
    this.made.set(key, `data:image/png;base64,${Buffer.from(made.png).toString('base64')}`);
    onChange();
  }
}
