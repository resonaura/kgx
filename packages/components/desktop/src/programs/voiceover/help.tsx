/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxPopover, Pressable, Text } from '@kgx/ui';
import { useTranslation, type Message } from '../../locale/i18n.js';

const SIZE = 24;

/** What one has to know to begin. */
const TOLD: readonly Message[] = [
  'Command-F5 turns VoiceOver on and off from anywhere.',
  'The rotor, Control-Option-U, has a list of each of these that a window or a page has.',
  'The whole screen is black while VoiceOver runs. Control-Option-Shift-F11 opens it again.',
];

/** The round button in the corner. */
export function Help(): React.ReactElement {
  const t = useTranslation();
  const [open, setOpen] = React.useState(false);
  return (
    <Box
      style={{
        layout: { position: 'absolute', inset: { right: px(16), bottom: px(16) }, zIndex: 2 },
      }}
    >
      <KgxPopover
        open={open}
        onOpenChange={setOpen}
        placement="top"
        align="end"
        style={{ layout: { width: px(330), padding: insets(14, 16) } }}
        trigger={
          <Pressable
            ariaLabel={t('Help')}
            ariaExpanded={open}
            onActivate={() => setOpen(!open)}
            style={{
              layout: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: px(SIZE),
                height: px(SIZE),
              },
              corners: corners(SIZE / 2, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', 0.12)),
              states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.18)) } },
            }}
          >
            <Text size={14} weight={600}>
              ?
            </Text>
          </Pressable>
        }
      >
        <Box style={{ layout: { display: 'flex', direction: 'column', gap: px(9) } }}>
          {TOLD.map((words) => (
            <Text key={words} size={12.5} style={{ typography: { lineHeight: 1.38 } }}>
              {t(words)}
            </Text>
          ))}
        </Box>
      </KgxPopover>
    </Box>
  );
}
