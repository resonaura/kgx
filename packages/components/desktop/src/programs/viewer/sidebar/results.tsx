/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Pressable, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { Strip } from '../../media/strip.js';
import { Heading, type PartProps } from './parts.js';

const ROW = 56;

/** Every place where the words that are looked for stand, with what stands around them. */
export function Results({ session, state }: PartProps): React.ReactElement {
  const t = useTranslation();
  const { pdfMatches, pdfMatchIndex } = state;
  const { length } = pdfMatches;
  const heights = React.useMemo(() => Array.from({ length }, () => ROW), [length]);
  return (
    <Stack gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
      <Heading>
        {length === 0 ? t('No results') : t('RESULTS ({count})', { count: length })}
      </Heading>
      <Strip ariaLabel={t('Search results')} heights={heights} shown={pdfMatchIndex}>
        {(index) => {
          const match = pdfMatches[index];
          if (!match) return null;
          const active = index === pdfMatchIndex;
          return (
            <Box style={{ layout: { padding: insets(0, 8) } }}>
              <Pressable
                ariaPressed={active}
                onActivate={() => session.showPdfMatch(index)}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'column',
                    gap: px(2),
                    padding: insets(6, 8),
                    width: pct(100),
                    height: px(ROW - 4),
                  },
                  corners: corners(8, 'round'),
                  material: new SolidMaterial(
                    active ? colorToken('selectionHighlight') : transparentColor,
                  ),
                }}
              >
                <Text size={11} weight={600} tone="secondary">
                  {t('Page {page}', { page: match.pageIndex + 1 })}
                </Text>
                <Text size={12} style={{ typography: { truncate: true } }}>
                  {match.before}
                  <Text size={12} weight={700}>
                    {match.span.text}
                  </Text>
                  {match.after}
                </Text>
              </Pressable>
            </Box>
          );
        }}
      </Strip>
    </Stack>
  );
}
