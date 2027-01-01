/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Pressable, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { Strip } from '../../media/strip.js';
import { FileThumbnail } from '../../media/thumbnails.js';
import { Heading, type PartProps } from './parts.js';

/** The height of a picture with its name in the sidebar. */
const ITEM = 152;

/** The pictures and documents of the folder. */
export function FileStrip({ session, state }: PartProps): React.ReactElement {
  const t = useTranslation();
  const { length } = state.siblings;
  const itemHeights = React.useMemo(() => Array.from({ length }, () => ITEM), [length]);
  return (
    <Stack gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
      <Heading>{t('ITEMS ({count})', { count: state.siblings.length })}</Heading>
      <Strip
        heights={itemHeights}
        shown={state.siblings.findIndex((entry) => entry.id === state.activeId)}
      >
        {(index) => {
          const entry = state.siblings[index];
          if (!entry) return null;
          const active = entry.id === state.activeId;
          return (
            <Box style={{ layout: { padding: insets(0, 10) } }}>
              <Pressable
                ariaLabel={entry.name}
                ariaPressed={active}
                onActivate={() => void session.openEntry(entry, state.siblings)}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    height: px(ITEM - 8),
                    gap: px(5),
                    padding: insets(6),
                    width: pct(100),
                  },
                  corners: corners(10, 'round'),
                  material: new SolidMaterial(
                    active ? colorToken('selectionHighlight') : transparentColor,
                  ),
                  border: {
                    width: active ? 1.5 : 0,
                    style: 'solid',
                    color: active ? colorToken('accent') : transparentColor,
                  },
                  states: {
                    hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
                  },
                }}
              >
                <FileThumbnail
                  fileBytes={entry.size}
                  id={entry.id}
                  name={entry.name}
                  bridge={session.currentBridge}
                  size={112}
                  revision={active ? state.revision : 0}
                />
                <Text
                  size={11}
                  weight={active ? 600 : 400}
                  tone={active ? 'primary' : 'secondary'}
                  style={{ layout: { maxWidth: px(136) }, typography: { truncate: true } }}
                >
                  {entry.name}
                </Text>
              </Pressable>
            </Box>
          );
        }}
      </Strip>
    </Stack>
  );
}
