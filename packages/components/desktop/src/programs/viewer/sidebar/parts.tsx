/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { KgxIcon, Pressable, Row, Text } from '@kgx/ui';
import type { ViewerSession, ViewerState } from '../session.js';

export interface PartProps {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}

/** The heading of a part of the sidebar, with what can be done there. */
export function Heading({
  children,
  actions,
}: {
  readonly children: string;
  readonly actions?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      justify="between"
      align="center"
      style={{ layout: { padding: insets(8, 12, 4, 12), flexShrink: 0 } }}
    >
      <Text size={10} weight={600} tone="muted">
        {children}
      </Text>
      {actions}
    </Row>
  );
}

export function MiniButton({
  label,
  icon,
  disabled,
  onPress,
}: {
  readonly label: string;
  readonly icon: string;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      disabled={disabled}
      stopPropagation
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(22),
          height: px(20),
          padding: insets(0),
        },
        corners: corners(5, 'round'),
        material: new SolidMaterial(colorToken('textPrimary', 0.08)),
        opacity: disabled ? 0.3 : 1,
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      <KgxIcon name={icon} size={11} />
    </Pressable>
  );
}
