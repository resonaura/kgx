/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  px,
  pct,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
  type ColorValue,
} from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { resolveWindowColors } from '../../../tokens/window.js';
import { useRetroLook, type RetroLook } from '../../../tokens/retro.js';
import { useKgxUi } from '../../context.js';
import { buttonInk } from '../../kit/button/contrast.js';
import { Pressable } from '../../elements.js';
import { ContextMenu } from '../../kit/context-menu.js';
import { nowMs } from '../../kit/controllable.js';
import type { FileItem, FileSort, FileViewProps } from './model.js';
export interface View extends FileViewProps {
  readonly width: number;
  readonly radius: (fallback: number) => number;
  readonly colors: ReturnType<typeof resolveWindowColors>;
  readonly retro?: RetroLook;
  readonly highlight: ColorValue;
  readonly ink: (active: boolean) => ColorValue;
  readonly handleKey: (event: HostKeyEvent) => void;
  readonly keyboardTarget: React.RefObject<string | null>;
  readonly height: number;
  readonly sort: FileSort;
  readonly onSelectionChange: (id: string | null) => void;
  readonly onSortChange: (sort: FileSort) => void;
}

export const fill: UiStyleSpec = {
  layout: { minHeight: px(0), minWidth: px(0), flexGrow: 1, width: pct(100) },
};
export const flexible: UiStyleSpec = {
  layout: { minWidth: px(0), flexGrow: 1, flexShrink: 1 },
  typography: { truncate: true },
};
export function useFileSelection() {
  const { theme, design } = useKgxUi();
  const retro = useRetroLook();
  const desktop = design?.resolved.component('window').slot('frame').state === 'bound';
  const colors = resolveWindowColors(theme);
  const highlight = colors.selection;
  const foreground = buttonInk(highlight, theme);
  return {
    colors,
    retro,
    radius: (fallback: number) =>
      retro ? retro.rowRadius : desktop ? Math.min(fallback, theme.palette.radii.inset) : fallback,
    highlight,
    ink: (active: boolean) =>
      retro ? retro.selectionInk(active) : active ? foreground : colorToken('textPrimary'),
  };
}
export const selection = (active: boolean) =>
  new SolidMaterial(active ? colorToken('accent') : transparentColor);

export function Entry({
  item,
  view,
  style,
  children,
}: {
  item: FileItem;
  view: View;
  style: UiStyleSpec;
  children: React.ReactNode;
}) {
  const last = React.useRef(-Infinity);
  const ref = React.useRef<unknown>(null);
  const { menu, onOpen, onSelectionChange, selection } = view;
  const selected = item.id === selection;
  const focus = () => {
    const target = ref.current;
    if (
      target &&
      typeof target === 'object' &&
      'focus' in target &&
      typeof target.focus === 'function'
    )
      target.focus();
  };
  React.useLayoutEffect(() => {
    if (!selected || view.keyboardTarget.current !== item.id) return;
    view.keyboardTarget.current = null;
    focus();
  }, [selected, item.id, view.keyboardTarget]);
  const activate = () => {
    view.keyboardTarget.current = null;
    focus();
    const current = nowMs();
    if (current - last.current < 400 && selected) {
      last.current = -Infinity;
      onOpen?.(item);
    } else {
      last.current = current;
      onSelectionChange(item.id);
    }
  };
  const button = (
    <Pressable
      pressableRef={ref}
      ariaLabel={item.name}
      ariaPressed={selected}
      style={style}
      onActivate={activate}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && (selected || !selection)) {
          event.stopPropagation();
          event.preventDefault();
          onOpen?.(item);
        } else view.handleKey(event);
      }}
    >
      {children}
    </Pressable>
  );
  if (!menu) return button;
  return (
    <ContextMenu
      aria-label={item.name + ' actions'}
      items={menu(item)}
      onOpenChange={(open) => {
        if (open) onSelectionChange(item.id);
      }}
      style={{ layout: { flexShrink: 0 } }}
    >
      {button}
    </ContextMenu>
  );
}
