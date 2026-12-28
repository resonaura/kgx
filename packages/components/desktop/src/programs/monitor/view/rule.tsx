/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, px, SolidMaterial } from '@kgx/ir';
import { Box } from '@kgx/ui';

/** A line along one side of the box around it. */
export function Rule({ at }: { readonly at: 'top' | 'bottom' }): React.ReactElement {
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), right: px(0), [at]: px(0) },
          height: px(1),
        },
        material: new SolidMaterial(colorToken('separator')),
        pointerEvents: 'none',
      }}
    />
  );
}
