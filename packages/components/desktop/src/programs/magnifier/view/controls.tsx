/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, px } from '@kgx/ir';
import { Box, Slider, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { Glass } from '../../photos/view/glass.js';
import { Tool } from '../../tools.js';
import { SIGNS } from '../icons.js';
import { sliderOfZoom, zoomOfSlider } from '../model/view.js';
import type { MagnifierSession } from '../session.js';
import { useKept, useOptics, useView } from './hooks.js';

/** The glass at the foot of the picture: how near it is, and what is done with it. */
export function Controls({
  session,
  width,
}: {
  readonly session: MagnifierSession;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const { aim, held, shot } = useView(session);
  const { phase } = useOptics(session);
  useKept(session);
  const here = session.size() !== null;
  const still = held !== null || shot !== null;
  const narrow = width < 470;
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), right: px(0), bottom: px(18) },
          display: 'flex',
          direction: 'row',
          justifyContent: 'center',
        },
        pointerEvents: 'none',
      }}
    >
      <Glass
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(10),
            padding: insets(6, 12),
          },
          corners: corners(26, 'round'),
          pointerEvents: 'auto',
        }}
      >
        <Tool
          label={t(still ? 'Live Picture' : 'Freeze Frame')}
          icon={SIGNS.hold}
          on={still}
          keys="Space"
          action={here || still ? session.hold : undefined}
        />
        <Box style={{ layout: { width: px(narrow ? 110 : 210), flexShrink: 1 } }}>
          <Slider
            aria-label={t('Zoom')}
            size="sm"
            min={0}
            max={1}
            step={0.005}
            value={sliderOfZoom(aim.zoom)}
            disabled={!here}
            onChange={(value) => session.zoom(zoomOfSlider(value))}
          />
        </Box>
        <Box style={{ layout: { width: px(44), flexShrink: 0 } }}>
          <Text size={12.5} weight={600} style={{ typography: { tabularNums: true } }}>
            {t('{zoom}×', { zoom: aim.zoom.toFixed(1) })}
          </Text>
        </Box>
        <Tool
          label={t('Light')}
          icon={SIGNS.light}
          on={session.lit}
          action={here ? session.light : undefined}
        />
        <Tool
          label={t('Rotate')}
          icon="rotate-cw"
          keys="Meta+R"
          action={here ? () => session.turn(1) : undefined}
        />
        <Tool
          label={t('Take Snapshot')}
          icon={SIGNS.take}
          keys="Meta+S"
          action={here && phase !== 'opening' ? () => session.take() : undefined}
        />
      </Glass>
    </Box>
  );
}
