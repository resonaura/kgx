/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, px, SolidMaterial } from '@kgx/ir';
import { Box } from '@kgx/ui';
import { privacyToneColor, type ShellPrivacyTone } from './colors.js';

export interface PrivacyDotProps {
  readonly tone: ShellPrivacyTone;
  readonly size?: number;
  readonly label?: string;
}

/**
 * Crisp circular macOS privacy indicator dot (Green = Camera, Orange = Mic, Purple = Screen)
 * shown adjacent to the Control Center icon and persisted in fullscreen mode.
 */
export const PrivacyDot = React.memo(function PrivacyDot({
  tone,
  size = 6,
  label,
}: PrivacyDotProps): React.ReactElement {
  return (
    <Box
      role={label ? 'status' : undefined}
      ariaLabel={label}
      dataKind="privacy-dot"
      dataAttrs={{ 'data-tone': tone }}
      style={{
        layout: {
          width: px(size),
          height: px(size),
          flexShrink: 0,
        },
        corners: corners(size / 2, 'round'),
        material: new SolidMaterial(privacyToneColor(tone)),
      }}
    />
  );
});
