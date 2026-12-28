/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, Text, useKgxUi } from '@kgx/ui';
import { createTooltipGlassMaterial, TOOLTIP_TAIL_H, TOOLTIP_TOTAL_H } from './tooltip-glass.js';

/** Unified Liquid Glass speech-bubble tooltip with analytical rim and zero border. */
export const DockLabel = React.memo(function DockLabel({
  text,
}: {
  readonly text: string;
}): React.ReactElement {
  const { theme, viewport } = useKgxUi();
  const material = React.useMemo(
    () =>
      viewport.reducedTransparency
        ? new SolidMaterial(theme.color('surfaceElevated'))
        : createTooltipGlassMaterial(theme),
    [theme, viewport.reducedTransparency],
  );
  return (
    <Box
      dataKind="dock-label-pill"
      style={{
        layout: {
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: px(TOOLTIP_TOTAL_H),
          padding: insets(0, 14, TOOLTIP_TAIL_H, 14),
          flexShrink: 0,
        },
        ...(viewport.reducedTransparency
          ? { corners: corners((TOOLTIP_TOTAL_H - TOOLTIP_TAIL_H) / 2, 'round') }
          : {}),
        material,
      }}
    >
      <Text
        size={13}
        weight={500}
        style={{
          layout: { position: 'relative' },
          typography: { whiteSpace: 'nowrap', color: colorToken('textPrimary') },
        }}
      >
        {text}
      </Text>
    </Box>
  );
});
