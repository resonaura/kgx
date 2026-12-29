/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import {
  ActionMenu,
  KgxIcon,
  Pressable,
  ToolbarGroup,
  useKgxUi,
  type KgxIconProps,
  type MenuEntry,
} from '@kgx/ui';
import { createGlassSurfaceMaterial } from '@kgx/theme-mizu';
import { useLocalize, localizeMenu } from '../locale/i18n.js';

const CLEAR = rgba(0, 0, 0, 0);

export interface ToolProps {
  readonly label: string;
  readonly icon?: KgxIconProps['icon'];
  readonly children?: React.ReactNode;
  readonly action?: (() => void) | undefined;
  readonly on?: boolean;
  readonly keys?: string;
}

export function Tool({ label, icon, children, action, on, keys }: ToolProps) {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      ariaPressed={on}
      ariaKeyShortcuts={keys}
      disabled={!action}
      onActivate={action}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          width: px(32),
          height: px(28),
          padding: insets(0),
        },
        corners: corners(14, 'round'),
        material: new SolidMaterial(on ? colorToken('selectionHighlight') : CLEAR),
        opacity: action ? 1 : 0.35,
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      {children ?? <KgxIcon icon={icon} size={17} strokeWidth={1.8} />}
    </Pressable>
  );
}

/** Tools on one piece of glass. */
export function Tools({ children }: { readonly children: React.ReactNode }) {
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

export function MenuTool({
  items,
  ...tool
}: Omit<ToolProps, 'action' | 'on'> & { readonly items: readonly MenuEntry[] }) {
  const localize = useLocalize();
  const [open, setOpen] = React.useState(false);
  return (
    <ActionMenu
      open={open}
      onOpenChange={setOpen}
      items={localizeMenu(items, localize)}
      aria-label={localize(tool.label)}
      trigger={<Tool {...tool} on={open} action={() => setOpen(!open)} />}
    />
  );
}

export const column: UiStyleSpec = {
  layout: { display: 'flex', direction: 'column', minWidth: px(0), minHeight: px(0) },
};

export const HEADER = 52;
