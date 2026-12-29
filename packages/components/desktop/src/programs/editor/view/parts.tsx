/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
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
import type { EditorSession, EditorState } from '../session.js';
import { CLEAR } from '../surface/look.js';
import { useLocalize } from '../../../locale/i18n.js';

export const HEADER = 52;

export const column: UiStyleSpec = {
  layout: { display: 'flex', direction: 'column', minWidth: px(0), minHeight: px(0) },
};

export const useEditorState = (session: EditorSession): EditorState =>
  React.useSyncExternalStore(session.store.subscribe, session.store.state, session.store.state);

export interface ToolProps {
  readonly label: string;
  readonly icon?: KgxIconProps['icon'];
  readonly children?: React.ReactNode;
  readonly action?: (() => void) | undefined;
  readonly on?: boolean;
  readonly keys?: string;
  readonly width?: number;
}

export function Tool({ label, icon, children, action, on, keys, width = 30 }: ToolProps) {
  const localize = useLocalize();
  return (
    <Pressable
      ariaLabel={localize(label)}
      title={localize(label)}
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
          minWidth: px(width),
          height: px(26),
          padding: children ? insets(0, 6) : insets(0),
        },
        corners: corners(13, 'round'),
        material: new SolidMaterial(on ? colorToken('selectionHighlight') : CLEAR),
        opacity: action ? 1 : 0.35,
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      {children ?? <KgxIcon icon={icon} size={15} strokeWidth={1.8} />}
    </Pressable>
  );
}

/** Liquid Glass toolbar group pill matching YuzuOS Files and Notes chrome. */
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
      heightPx={32}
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
      items={items}
      aria-label={localize(tool.label)}
      trigger={<Tool {...tool} on={open} action={() => setOpen(!open)} />}
    />
  );
}
