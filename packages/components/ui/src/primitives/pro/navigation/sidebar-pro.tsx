/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { pct, px, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { Box, Row, Stack, Text } from '../../elements.js';
import { useControllable } from '../../kit/controllable.js';
import {
  Sidebar as KitSidebar,
  SidebarContent,
  SidebarFooter,
  KgxSidebarGroup,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarSection,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from '../../kit/sidebar/index.js';
import { Chip } from '../../display/badge-chip.js';
import { Tooltip } from '../../overlay/tooltip.js';

const SidebarPagesContext = React.createContext<{
  readonly activeValue: string;
  readonly setActiveValue: (val: string) => void;
} | null>(null);

export function useSidebarPages() {
  return React.useContext(SidebarPagesContext);
}

export function SidebarPages({
  value: controlledValue,
  defaultValue = '',
  onValueChange,
  className,
  style,
  children,
}: {
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (val: string) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const [activeValue, setActiveValue] = useControllable(
    controlledValue,
    defaultValue,
    onValueChange,
  );
  return (
    <SidebarPagesContext.Provider value={{ activeValue, setActiveValue }}>
      <Box
        className={className}
        dataKind="sidebar-pages"
        style={composeStyles({ layout: { flexGrow: 1, minWidth: px(0) } }, style)}
      >
        {children}
      </Box>
    </SidebarPagesContext.Provider>
  );
}

export function SidebarPage({
  value,
  className,
  style,
  children,
}: {
  readonly value: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const pages = React.useContext(SidebarPagesContext);
  if (pages && pages.activeValue !== value) return null;
  return (
    <Box className={className} dataKind="sidebar-page" style={style}>
      {children}
    </Box>
  );
}

export function SidebarMain({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      gapPx={0}
      className={className}
      dataKind="sidebar-main"
      style={composeStyles({ layout: { flexGrow: 1, minWidth: px(0), height: pct(100) } }, style)}
    >
      {children}
    </Stack>
  );
}

export function SidebarMenuItemContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      align="center"
      gapPx={8}
      className={className}
      style={composeStyles({ layout: { flexGrow: 1, minWidth: px(0) } }, style)}
    >
      {children}
    </Row>
  );
}

export function SidebarMenuIcon({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      ariaHidden
      className={className}
      style={composeStyles({ layout: { flexShrink: 0 } }, style)}
    >
      {children}
    </Box>
  );
}

export function SidebarMenuLabel({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text
      size={13}
      weight={500}
      tone="primary"
      className={className}
      style={composeStyles({ typography: { truncate: true } }, style)}
    >
      {children}
    </Text>
  );
}

export function SidebarMenuChip({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Chip size="sm" variant="soft">
      {children}
    </Chip>
  );
}

export function SidebarMenuActions({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row align="center" gapPx={4} className={className} style={style}>
      {children}
    </Row>
  );
}

export function SidebarRail(): React.ReactElement | null {
  return null;
}

export function SidebarMobile({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <>{children}</>;
}

export const Sidebar = Object.assign(KitSidebar, {
  Provider: SidebarProvider,
  Header: SidebarHeader,
  Content: SidebarContent,
  Footer: SidebarFooter,
  Group: KgxSidebarGroup,
  GroupLabel: SidebarHeader,
  GroupAction: SidebarMenuAction,
  GroupContent: SidebarContent,
  Inset: SidebarInset,
  Menu: SidebarMenu,
  MenuSection: SidebarSection,
  MenuHeader: SidebarHeader,
  MenuItem: SidebarMenuItem,
  MenuButton: SidebarMenuButton,
  MenuItemContent: SidebarMenuItemContent,
  MenuIcon: SidebarMenuIcon,
  MenuLabel: SidebarMenuLabel,
  MenuChip: SidebarMenuChip,
  MenuActions: SidebarMenuActions,
  MenuAction: SidebarMenuAction,
  MenuBadge: SidebarMenuBadge,
  MenuTrigger: SidebarMenuButton,
  MenuIndicator: SidebarMenuBadge,
  Submenu: SidebarMenuSub,
  MenuSub: SidebarMenuSub,
  MenuSubItem: SidebarMenuSubItem,
  MenuSubButton: SidebarMenuSubButton,
  Separator: SidebarSeparator,
  Trigger: SidebarTrigger,
  Rail: SidebarRail,
  Main: SidebarMain,
  Pages: SidebarPages,
  Page: SidebarPage,
  Mobile: SidebarMobile,
  Tooltip,
});

export { useSidebar };
