/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { renderLayeredIcon, type LayeredIcon } from '@kgx/icons';
import type { IconPicture } from '@kgx/shell';
import type { IconLook } from '../core/ports.js';
import { APP_ART } from './art.js';
import { LIVE, type LivePart } from './live.js';
import { trashIconPicture } from './trash/index.js';

/** Icons in every look, each drawn once. */
export class LayeredIcons {
  private readonly made = new Map<string, IconPicture>();

  constructor(
    private readonly art: Readonly<Record<string, LayeredIcon>> = APP_ART,
    private readonly live: Readonly<Record<string, LivePart>> = LIVE,
  ) {}

  get(id: string, look: IconLook): IconPicture | undefined {
    const name = [id, look.appearance, look.tint, look.dark, look.wash].join('/');
    const known = this.made.get(name);
    if (known !== undefined) return known;
    if (id === 'trash-empty' || id === 'trash-full') {
      const picture = trashIconPicture(id === 'trash-full', look);
      this.made.set(name, picture);
      return picture;
    }
    const icon = this.art[id];
    if (!icon) return undefined;
    const glass = look.appearance === 'clear' || look.appearance === 'tinted';
    const part = this.live[id];
    // Bake the edge rim into the cached icon SVG for opaque themes so regular Dock icons cost
    // zero live WGSL shaders; reserve live IconGlass + IconRim strictly for clear/tinted themes.
    const draw = (small: boolean): string =>
      `data:image/svg+xml,${encodeURIComponent(renderLayeredIcon(icon, { ...look, glass, rim: !glass, small }))}`;
    const fine = icon.groups.some(({ layers }) => layers.some((layer) => layer.fine));
    const picture: IconPicture = {
      src: draw(false),
      ...(fine ? { small: draw(true) } : {}),
      glass: glass && !icon.unframed,
      rim: glass && !icon.unframed,
      ...(part ? { live: part(look) } : {}),
    };
    this.made.set(name, picture);
    return picture;
  }
}
