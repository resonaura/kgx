/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type ColorValue,
} from '@kgx/ir';
import { Box, KgxIcon, Pressable, Text } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { PAGE_NAMES } from './names.js';
import type { Page } from './session.js';
import { PAGE_SIGNS } from './signs.js';

const ROW = 32;
const TILE = 21;

/** Dark in both modes, as the tiles of what belongs to VoiceOver itself are. */
const INK = colorToken('shadow', 1);
const COLOURS: Readonly<Record<Page, ColorValue>> = {
  general: INK,
  verbosity: colorToken('hueBlue'),
  speech: INK,
  navigation: colorToken('hueBlue'),
  web: colorToken('hueBlue'),
  sound: colorToken('hueRed'),
  visuals: colorToken('hueBlue'),
  commanders: colorToken('textMuted'),
  braille: colorToken('hueBlue'),
  activities: colorToken('hueBlue'),
};

function Tile({ page }: { readonly page: Page }): React.ReactElement {
  const colour = COLOURS[page];
  const icon = PAGE_SIGNS[page];
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          display: 'flex',
          width: px(TILE),
          height: px(TILE),
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        },
        corners: corners(TILE * 0.27, 'superellipse'),
        glassRim: { preset: 'control' },
        material: new GradientMaterial(
          [
            { offset: 0, color: colour },
            { offset: 1, color: colour },
          ],
          180,
        ),
      }}
    >
      <KgxIcon icon={icon} color={colorToken('infoForeground')} size={TILE * 0.7} />
    </Box>
  );
}

/** The pages, each with a coloured sign. The chosen one has the colour of the person. */
export function Pages({
  pages,
  chosen,
  onPick,
}: {
  readonly pages: readonly Page[];
  readonly chosen: Page;
  readonly onPick: (page: Page) => void;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <Box
      style={{ layout: { display: 'flex', direction: 'column', width: pct(100), flexShrink: 0 } }}
    >
      {pages.map((page) => {
        const on = page === chosen;
        return (
          <Pressable
            key={page}
            ariaLabel={t(PAGE_NAMES[page])}
            ariaSelected={on}
            onActivate={() => onPick(page)}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(12),
                width: pct(100),
                height: px(ROW),
                padding: insets(0, 14),
                flexShrink: 0,
              },
              corners: corners(8, 'superellipse', 1.4),
              material: new SolidMaterial(on ? colorToken('accent') : transparentColor),
              states: on
                ? {}
                : { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
            }}
          >
            <Tile page={page} />
            <Text
              size={13}
              weight={on ? 600 : 400}
              style={{
                layout: { flexGrow: 1, minWidth: px(0) },
                typography: {
                  truncate: true,
                  ...(on ? { color: colorToken('accentForeground') } : {}),
                },
              }}
            >
              {t(PAGE_NAMES[page])}
            </Text>
          </Pressable>
        );
      })}
    </Box>
  );
}
