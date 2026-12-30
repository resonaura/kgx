/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { resolveColorToCss } from '@kgx/host';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, Text, useKgxUi, VectorGraphic } from '@kgx/ui';
import { CAPITAL, LETTERS } from './letters.js';

const HEIGHT = 16;
const LEAST = 22;
const RADIUS = 4.5;
const SIZE = 10;
const SIDE = 4;

/** Where each letter begins and how wide the plate is, or null where a letter has no outline. */
function lay(text: string): { readonly width: number; readonly path: string } | null {
  const letters = [...text];
  if (letters.length === 0 || letters.some((letter) => !Object.hasOwn(LETTERS, letter)))
    return null;
  const scale = SIZE / 1000;
  const wide = letters.reduce((sum, letter) => sum + (LETTERS[letter]?.[0] ?? 0) * scale, 0);
  const width = Math.max(LEAST, Math.ceil(wide + SIDE * 2));
  const base = (HEIGHT + CAPITAL * scale) / 2;
  let x = (width - wide) / 2;
  const path = letters
    .map((letter) => {
      const [advance = 0, shape = ''] = LETTERS[letter] ?? [];
      const drawn = `<path transform="translate(${x.toFixed(2)} ${base.toFixed(2)}) scale(${scale})" d="${shape}"/>`;
      x += advance * scale;
      return drawn;
    })
    .join('');
  return { width, path };
}

/** A plate with the letters cut out of it, so that what is behind shows through them. */
function CutOut({ width, path }: { readonly width: number; readonly path: string }) {
  const { theme } = useKgxUi();
  const id = React.useId().replaceAll(':', '');
  const area = `width="${width}" height="${HEIGHT}"`;
  return (
    <VectorGraphic
      viewWidth={width}
      viewHeight={HEIGHT}
      width={width}
      height={HEIGHT}
      stroke={resolveColorToCss(colorToken('textPrimary', 0.9), theme, false)}
      rawSvgMarkup={
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${HEIGHT}" ${area}>` +
        `<mask id="${id}-letters" x="0" y="0" ${area} maskUnits="userSpaceOnUse">` +
        `<rect ${area} fill="white"/><g fill="black">${path}</g></mask>` +
        `<rect ${area} rx="${RADIUS}" fill="currentColor" mask="url(#${id}-letters)"/></svg>`
      }
      ariaHidden
    />
  );
}

/** Keyboard input source pill: outline for Latin in the bar, solid for non-Latin and menus. */
export function InputBadge({
  children,
  solid = false,
}: {
  readonly children: string;
  readonly solid?: boolean;
}): React.ReactElement {
  const cut = React.useMemo(() => (solid ? lay(children) : null), [solid, children]);
  const plate = solid && cut === null;
  return (
    <Box
      ariaHidden
      dataKind="input-badge"
      dataAttrs={{ 'data-badge-style': solid ? 'solid' : 'outline' }}
      style={{
        layout: {
          height: px(HEIGHT),
          minWidth: px(LEAST),
          padding: cut ? insets(0) : insets(0, SIDE),
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        },
        ...(cut ? {} : { corners: corners(RADIUS, 'round') }),
        ...(plate ? { material: new SolidMaterial(colorToken('textPrimary', 0.9)) } : {}),
        ...(solid
          ? {}
          : { border: { width: 1.25, style: 'solid', color: colorToken('textPrimary', 0.88) } }),
      }}
    >
      {cut ? (
        <CutOut {...cut} />
      ) : (
        <Text
          tone={solid ? undefined : 'primary'}
          size={SIZE}
          weight={solid ? 700 : 600}
          style={{
            typography: { lineHeight: 1, ...(solid ? { color: colorToken('surface') } : {}) },
          }}
        >
          {children}
        </Text>
      )}
    </Box>
  );
}
