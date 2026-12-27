/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { renderLayeredIcon, type LayeredIcon } from '@kgx/icons';
import type { IconPicture } from '@kgx/shell';
import type { IconLook } from '../core/ports.js';
import { APP_ART } from './art.js';
import { LIVE } from './live.js';

/** Icons in every look, each drawn once. */
export class LayeredIcons {
  private readonly made = new Map<string, IconPicture>();

  constructor(private readonly art: Readonly<Record<string, LayeredIcon>> = APP_ART) {}

  get(id: string, look: IconLook): IconPicture | undefined {
    const icon = this.art[id];
    if (!icon) return undefined;
    const name = [id, look.appearance, look.tint, look.dark, look.wash].join('/');
    const known = this.made.get(name);
    if (known !== undefined) return known;
    const glass = look.appearance === 'clear' || look.appearance === 'tinted';
    const part = LIVE[id];
    const picture: IconPicture = {
      src: `data:image/svg+xml,${encodeURIComponent(renderLayeredIcon(icon, { ...look, glass, rim: false }))}`,
      glass: glass && !icon.unframed,
      rim: !icon.unframed,
      ...(part ? { live: part(look) } : {}),
    };
    this.made.set(name, picture);
    return picture;
  }
}
