/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type * as React from 'react';
import { colorToken, corners, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon } from '@kgx/ui';

const SIGN = {
  width: 24,
  height: 24,
  body: '<path fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM5.7 5.7l12.6 12.6"/>',
} as const;

/** The icon of a program that cannot start here: it is pale, and has a sign in the corner. */
export function Barred({
  size,
  children,
}: {
  readonly size: number;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const sign = Math.max(8, Math.round(size * 0.36));
  return (
    <Box style={{ layout: { position: 'relative', width: px(size), height: px(size) } }}>
      <Box style={{ opacity: 0.45 }}>{children}</Box>
      <Box
        ariaHidden
        style={{
          layout: {
            position: 'absolute',
            inset: { right: px(0), bottom: px(0) },
            width: px(sign),
            height: px(sign),
          },
          corners: corners(sign / 2, 'round'),
          material: new SolidMaterial(colorToken('surfaceElevated')),
        }}
      >
        <KgxIcon icon={SIGN} size={sign} color={colorToken('textSecondary')} />
      </Box>
    </Box>
  );
}
