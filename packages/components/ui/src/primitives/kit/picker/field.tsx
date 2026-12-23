/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Pressable } from '../../elements.js';

/**
 * A field in the page that is typed into somewhere else: in the popover that it opens. It looks as
 * always and is one button, also for a screen reader and a remote.
 */
export function FieldDoor({
  label,
  open,
  disabled,
  radiusPx = 999,
  onOpen,
  children,
}: {
  readonly label?: string;
  readonly open: boolean;
  readonly disabled?: boolean;
  /** The corners of the field, for the ring that says that it has the focus. */
  readonly radiusPx?: number;
  readonly onOpen: () => void;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <Box style={{ layout: { position: 'relative', width: pct(100) } }}>
      <Box inert style={{ layout: { width: pct(100) } }}>
        {children}
      </Box>
      <Pressable
        role="combobox"
        ariaLabel={label}
        ariaExpanded={open}
        disabled={disabled}
        onActivate={onOpen}
        style={{
          layout: { position: 'absolute', inset: insets(0) },
          material: new SolidMaterial(transparentColor),
          corners: corners(radiusPx, 'round'),
          border: { width: 0, style: 'none', color: transparentColor },
          states: {
            focus: { border: { width: 2, style: 'solid', color: colorToken('focusRing') } },
          },
        }}
      />
    </Box>
  );
}
