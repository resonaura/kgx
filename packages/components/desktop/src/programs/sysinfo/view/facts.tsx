/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import { Box, ScrollView, Text } from '@kgx/ui';
import type { InfoItem } from '../model.js';
import { linesOf } from '../words.js';
import { useWords } from './parts.js';

const LABEL = 210;

/** All that is known of one thing, name by name. */
export function Facts({
  item,
  width,
}: {
  readonly item: InfoItem;
  readonly width: number;
}): React.ReactElement {
  const words = useWords();
  const lines = React.useMemo(() => linesOf(item.facts, words), [item, words]);
  const label = Math.min(LABEL, width * 0.42);
  return (
    <ScrollView
      style={{
        layout: { flexGrow: 1, height: px(0), minHeight: px(0), padding: insets(14, 20, 22, 20) },
      }}
    >
      <Text size={14} weight={700}>
        {words.value(item.name)}
      </Text>
      <Box style={{ layout: { height: px(10) } }} />
      {lines.map(({ depth, label: name, value }, at) => (
        <Box
          // The same name may stand in several groups, and the lines never change places.
          key={`${at} ${name}`}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              gap: px(12),
              width: pct(100),
              padding: insets(value === undefined ? 8 : 2, 0, 2, depth * 16),
            },
          }}
        >
          <Text
            size={11.5}
            weight={value === undefined ? 600 : 400}
            tone={value === undefined ? 'primary' : 'secondary'}
            style={{
              layout: value === undefined ? {} : { width: px(label - depth * 16), flexShrink: 0 },
              typography: { fontFamily: 'mono' },
            }}
          >
            {`${name}:`}
          </Text>
          {value !== undefined && (
            <Text
              size={11.5}
              style={{
                layout: { flexGrow: 1, width: px(0) },
                typography: { fontFamily: 'mono', whiteSpace: 'pre-wrap' },
              }}
            >
              {value}
            </Text>
          )}
        </Box>
      ))}
    </ScrollView>
  );
}
