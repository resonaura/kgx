/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import { Image } from '@kgx/ui';
import { px } from '@kgx/ir';
import { fileArt } from './files.js';
type Base = { readonly name: string; readonly size: number };
export function FileArt({ name, size }: Base) {
  return (
    <Image
      alt=""
      ariaHidden
      src={fileArt(name)}
      objectFit="contain"
      style={{
        layout: { width: px(size), height: px(size), flexShrink: 0 },
        pointerEvents: 'none',
      }}
    />
  );
}
