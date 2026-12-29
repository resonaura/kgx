/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { createGlassSurfaceMaterial } from '@kgx/theme-mizu';
import { Box, useKgxUi } from '@kgx/ui';

/** A piece of glass that floats over photos. */
export function Glass({
  style,
  children,
}: {
  readonly style: UiStyleSpec;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const { theme, viewport } = useKgxUi();
  const material = React.useMemo(
    () =>
      viewport.reducedTransparency
        ? new SolidMaterial(colorToken('surfaceElevated'))
        : createGlassSurfaceMaterial(theme, { variant: 'regular', refractionStrength: 10 }),
    [theme, viewport.reducedTransparency],
  );
  return <Box style={{ corners: corners(99, 'round'), ...style, material }}>{children}</Box>;
}
