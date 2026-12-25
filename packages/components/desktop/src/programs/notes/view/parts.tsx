/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  px,
  SolidMaterial,
  type ColorValue,
  type UiStyleSpec,
} from '@kgx/ir';
import {
  ActionMenu,
  KgxIcon,
  Pressable,
  resolveWindowColors,
  ToolbarGroup,
  useKgxUi,
  type KgxIconProps,
  type MenuEntry,
} from '@kgx/ui';
import { createGlassSurfaceMaterial } from '@kgx/theme-mizu';
import { CLEAR } from '../editor/look.js';
import type { NotesSession, View } from '../session.js';
import type { Library } from '../library/types.js';

export const useView = (session: NotesSession): View =>
  React.useSyncExternalStore(session.view.subscribe, session.view.state, session.view.state);
export const useLibrary = ({ store }: NotesSession): Library =>
  React.useSyncExternalStore(store.subscribe, store.state, store.state);

export interface Picked {
  readonly fill: ColorValue;
  readonly text: ColorValue;
  readonly dim: ColorValue;
}

/** What is chosen has the accent while the keyboard is there, and is gray otherwise. */
export function usePicked(here: boolean): Picked {
  const { theme } = useKgxUi();
  if (!here) {
    return {
      fill: colorToken('textPrimary', theme.mode === 'dark' ? 0.16 : 0.1),
      text: colorToken('textPrimary'),
      dim: colorToken('textSecondary'),
    };
  }
  return {
    fill: resolveWindowColors(theme).selection,
    text: colorToken('accentForeground'),
    dim: colorToken('accentForeground', 0.78),
  };
}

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
  const [open, setOpen] = React.useState(false);
  return (
    <ActionMenu
      open={open}
      onOpenChange={setOpen}
      items={items}
      aria-label={tool.label}
      trigger={<Tool {...tool} on={open} action={() => setOpen(!open)} />}
    />
  );
}

export const column: UiStyleSpec = {
  layout: { display: 'flex', direction: 'column', minWidth: px(0), minHeight: px(0) },
};

export const HEADER = 52;
