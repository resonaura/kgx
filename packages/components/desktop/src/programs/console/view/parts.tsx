/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Pressable, Text } from '@kgx/ui';
import type { ConsoleLook, ConsoleSession } from '../session.js';

export const useLook = ({ view }: ConsoleSession): ConsoleLook =>
  React.useSyncExternalStore(view.subscribe, view.state, view.state);

/** A small button with a word in it. */
export function Chip({
  label,
  on,
  action,
}: {
  readonly label: string;
  readonly on?: boolean;
  readonly action: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      ariaPressed={on}
      onActivate={action}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          height: px(24),
          padding: insets(0, 10),
          flexShrink: 0,
        },
        corners: corners(12, 'round'),
        material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) } },
      }}
    >
      <Text size={12} weight={500} tone={on ? 'primary' : 'secondary'}>
        {label}
      </Text>
    </Pressable>
  );
}
