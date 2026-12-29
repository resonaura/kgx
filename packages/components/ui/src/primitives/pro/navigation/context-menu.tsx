/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { menuContract } from '@kgx/contracts';
import { SkinRim, useSkin } from '../../../design/skin.js';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { useMenuMetrics } from '../../kit/picker/metrics.js';
import { createGlassSurfaceMaterial } from '../../../tokens/controls.js';
import { Box } from '../../elements.js';
import { useControllable } from '../../kit/controllable.js';
import {
  MenuLayer,
  ContextMenu as KitContextMenu,
  type ContextMenuProps as KitContextMenuProps,
} from '../../kit/context-menu.js';
import {
  DropdownHeader,
  DropdownItem,
  DropdownItemIndicator,
  DropdownMenu,
  DropdownSection,
  DropdownSeparator,
  DropdownSubmenuIndicator,
  DropdownSubmenuTrigger,
} from '../../collection/dropdown.js';
import { useSay } from '../../provider/language.js';

interface CompoundContextMenuCtx {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly point: { readonly x: number; readonly y: number };
  readonly setPoint: (pt: { readonly x: number; readonly y: number }) => void;
  readonly isDisabled: boolean;
}

const CompoundContextMenuContext = React.createContext<CompoundContextMenuCtx | null>(null);

export interface CompoundContextMenuProps {
  readonly id?: string;
  readonly items?: KitContextMenuProps['items'];
  readonly 'aria-label'?: string;
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly isDisabled?: boolean;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function ContextMenuRoot(props: CompoundContextMenuProps): React.ReactElement {
  const t = useSay();
  const ctx = useKgxUi();
  if (props.items !== undefined) {
    return (
      <KitContextMenu
        id={props.id}
        items={props.items}
        aria-label={props['aria-label'] ?? t('Context menu')}
        disabled={props.disabled ?? props.isDisabled}
        className={props.className}
        style={props.style}
        onOpenChange={props.onOpenChange}
      >
        {props.children}
      </KitContextMenu>
    );
  }
  const {
    id,
    open: controlledOpen,
    defaultOpen = false,
    onOpenChange,
    isDisabled,
    disabled,
    className,
    style,
    children,
  } = props;
  const [open, setOpen] = useControllable(controlledOpen, defaultOpen, onOpenChange);
  const [point, setPoint] = React.useState({ x: 40, y: 40 });
  const effDisabled = Boolean(isDisabled ?? disabled);

  React.useEffect(() => {
    if (!open) return undefined;
    return ctx.host.subscribeEscape?.(() => setOpen(false));
  }, [ctx.host, open, setOpen]);

  return (
    <CompoundContextMenuContext.Provider
      value={{ open, setOpen, point, setPoint, isDisabled: effDisabled }}
    >
      <Box
        id={id}
        className={className}
        dataKind="context-menu-root"
        style={composeStyles({ layout: { position: 'relative' } }, style)}
      >
        {children}
      </Box>
    </CompoundContextMenuContext.Provider>
  );
}

export function ContextMenuTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const cm = React.useContext(CompoundContextMenuContext);
  return (
    <Box
      className={className}
      dataKind="context-menu-trigger"
      onContextMenu={(ev) => {
        if (cm?.isDisabled) return;
        ev.preventDefault();
        cm?.setPoint({ x: ev.clientX, y: ev.clientY });
        cm?.setOpen(true);
      }}
      onSecondaryPress={(point) => {
        if (cm?.isDisabled) return;
        if (point) cm?.setPoint(point);
        cm?.setOpen(true);
      }}
      style={style}
    >
      {children}
    </Box>
  );
}

export function ContextMenuPopover({
  className,
  style,
  children,
}: {
  readonly offset?: number;
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const { theme, viewport } = useKgxUi();
  const { compact, radius } = useMenuMetrics();

  const cm = React.useContext(CompoundContextMenuContext);
  const skin = useSkin(menuContract.name);
  if (!cm?.open) return null;

  return (
    <MenuLayer
      point={cm.point}
      className={className}
      onOpenChange={cm.setOpen}
      style={composeStyles(
        skin.style(
          'surface',
          {
            layout: {
              minWidth: px(188),
              padding: insets(4),
            },
            material: compact
              ? createGlassSurfaceMaterial(theme, {
                  variant: 'menu',
                  rimPreset: 'none',
                  reducedTransparency: viewport.reducedTransparency,
                })
              : new SolidMaterial(colorToken('surfaceElevated')),
            corners: compact
              ? corners(radius, 'superellipse', 1.4)
              : corners(theme.palette.radii.panel),
            border: { width: compact ? 0.5 : 1, style: 'solid', color: colorToken('border') },
          },
          ['overlay', 'surface'],
        ),
        style,
      )}
    >
      {children}
      {compact && !viewport.reducedTransparency && (
        <SkinRim skin={skin} preset="panel" radiusPx={radius} opacity={0.68} />
      )}
    </MenuLayer>
  );
}

export const ContextMenu = Object.assign(ContextMenuRoot, {
  Trigger: ContextMenuTrigger,
  Popover: ContextMenuPopover,
  Menu: DropdownMenu,
  Item: DropdownItem,
  ItemIndicator: DropdownItemIndicator,
  Section: DropdownSection,
  Header: DropdownHeader,
  SubmenuTrigger: DropdownSubmenuTrigger,
  SubmenuIndicator: DropdownSubmenuIndicator,
  Separator: DropdownSeparator,
});
