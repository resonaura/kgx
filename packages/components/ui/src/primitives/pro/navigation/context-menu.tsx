/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { menuContract } from '@kgx/contracts';
import { useSkin } from '../../../design/skin.js';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Box } from '../../elements.js';
import { useControllable } from '../../kit/controllable.js';
import {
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
  const ctx = useKgxUi();
  if (props.items !== undefined) {
    return (
      <KitContextMenu
        id={props.id}
        items={props.items}
        aria-label={props['aria-label'] ?? 'Context menu'}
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
      onSecondaryPress={() => {
        if (!cm?.isDisabled) cm?.setOpen(true);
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
  const { theme, portal } = useKgxUi();
  const cm = React.useContext(CompoundContextMenuContext);
  const skin = useSkin(menuContract.name);
  if (!cm?.open) return null;

  const node = (
    <Box
      onBackdropPress={() => cm.setOpen(false)}
      style={{
        layout: { position: 'fixed', inset: insets(0), zIndex: 720 },
        material: new SolidMaterial(transparentColor),
      }}
    >
      <Box
        stopPropagation
        className={className}
        dataKind="context-menu-popover"
        style={composeStyles(
          skin.style(
            'surface',
            {
              layout: {
                position: 'fixed',
                inset: { left: px(cm.point.x), top: px(cm.point.y) },
                minWidth: px(188),
                padding: insets(4),
              },
              material: new SolidMaterial(colorToken('surfaceElevated')),
              corners: corners(theme.palette.radii.panel),
              border: { width: 1, style: 'solid', color: colorToken('border') },
            },
            ['overlay', 'surface'],
          ),
          style,
        )}
      >
        {children}
      </Box>
    </Box>
  );
  return <>{portal ? portal(node) : node}</>;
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
