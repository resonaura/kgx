/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, type UiStyleSpec } from '@kgx/ir';
import { Box, createDialogVibrancyMaterial, useKgxUi } from '@kgx/ui';

/**
 * What the shell asks the person on. It is frosted all the way, as the dialogs of KGX are: clear
 * glass lets a busy window through, and a question has to be read before it is answered.
 */
export function QuestionPanel({
  dataKind,
  radiusPx = 18,
  style,
  children,
}: {
  readonly dataKind?: string;
  readonly radiusPx?: number;
  readonly style?: UiStyleSpec;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const { theme, viewport } = useKgxUi();
  const material = React.useMemo(
    () => createDialogVibrancyMaterial(theme, viewport.reducedTransparency),
    [theme, viewport.reducedTransparency],
  );
  return (
    <Box
      dataKind={dataKind}
      style={{
        corners: corners(radiusPx, 'superellipse'),
        border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
        shadows: [{ offsetX: 0, offsetY: 22, blurRadius: 52, color: colorToken('shadow') }],
        ...style,
        layout: {
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          gap: px(12),
          overflow: 'hidden',
          ...style?.layout,
        },
        material,
      }}
    >
      {children}
    </Box>
  );
}
