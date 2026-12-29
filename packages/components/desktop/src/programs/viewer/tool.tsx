/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { createGlassSurfaceMaterial } from '@kgx/theme-mizu';
import { KgxIcon, Pressable, ToolbarGroup, useKgxUi, type KgxIconProps } from '@kgx/ui';
import { useLocalize } from '../../locale/i18n.js';

export function ViewerTool({
  label,
  icon,
  on,
  more,
  disabled,
  onPress,
}: {
  readonly label: string;
  readonly icon: KgxIconProps['icon'];
  readonly on?: boolean;
  /** It opens a list. */
  readonly more?: boolean;
  readonly disabled?: boolean;
  readonly onPress?: () => void;
}): React.ReactElement {
  const localize = useLocalize();
  return (
    <Pressable
      ariaLabel={localize(label)}
      title={localize(label)}
      ariaPressed={on}
      disabled={disabled || !onPress}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(1),
          width: px(more ? 40 : 30),
          height: px(28),
          padding: insets(0),
          flexShrink: 0,
        },
        corners: corners(14, 'round'),
        material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
        opacity: disabled || !onPress ? 0.35 : 1,
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      <KgxIcon icon={icon} size={16} strokeWidth={1.85} />
      {more && <KgxIcon name="chevron-down" size={9} strokeWidth={2.4} />}
    </Pressable>
  );
}

export function ViewerPill({
  children,
}: {
  readonly children: React.ReactNode;
}): React.ReactElement {
  const { theme, viewport } = useKgxUi();
  const material = React.useMemo(
    () =>
      viewport.reducedTransparency
        ? new SolidMaterial(colorToken('surfaceElevated'))
        : createGlassSurfaceMaterial(theme, { variant: 'field', refractionStrength: 6 }),
    [theme, viewport.reducedTransparency],
  );
  return (
    <ToolbarGroup
      heightPx={34}
      style={{ material, layout: { padding: insets(0, 3), gap: px(1), flexShrink: 0 } }}
    >
      {children}
    </ToolbarGroup>
  );
}
