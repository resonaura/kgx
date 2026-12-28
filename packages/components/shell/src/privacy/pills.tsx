/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Row, Text } from '@kgx/ui';
import { privacyToneColor, privacyToneForeground, type ShellPrivacyTone } from './colors.js';

export interface PrivacyMenuPillProps {
  readonly tone: ShellPrivacyTone;
  readonly icon: string;
  /** Optional nested orange mic dot inside the Green Camera pill when the same app uses both. */
  readonly withMicDot?: boolean;
  /** Optional count badge when 2+ apps simultaneously use the same media kind. */
  readonly count?: number;
}

/**
 * Interactive macOS Sonoma/Sequoia colored Menu Bar media pill:
 * - Green (`video`): Camera in use (nests mic controls when the same app also captures audio)
 * - Orange (`mic`): Microphone in use (audio-only)
 * - Purple (`screen-share`): Screen Recording / Sharing / System Audio capture
 */
export const PrivacyMenuPill = React.memo(function PrivacyMenuPill({
  tone,
  icon,
  withMicDot = false,
  count,
}: PrivacyMenuPillProps): React.ReactElement {
  const fg = privacyToneForeground();
  return (
    <Box
      dataKind="privacy-menu-pill"
      dataAttrs={{ 'data-tone': tone }}
      style={{
        layout: {
          height: px(20),
          padding: insets(0, 7),
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
        corners: corners(10, 'round'),
        material: new SolidMaterial(privacyToneColor(tone)),
      }}
    >
      <Row align="center" gapPx={4}>
        <KgxIcon name={icon} size={12} color={fg} />
        {withMicDot && (
          <Box
            dataKind="privacy-pill-mic-dot"
            style={{
              layout: { width: px(5), height: px(5), flexShrink: 0 },
              corners: corners(3, 'round'),
              material: new SolidMaterial(privacyToneColor('orange')),
            }}
          />
        )}
        {count !== undefined && count > 1 && (
          <Text size={10} weight={700} style={{ typography: { color: fg } }}>
            {String(count)}
          </Text>
        )}
      </Row>
    </Box>
  );
});
