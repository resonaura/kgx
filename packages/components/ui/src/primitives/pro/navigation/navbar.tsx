/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import type { ControlSize } from '../../../tokens/controls.js';
import { Box, Pressable, Row, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Separator } from '../../layout/separator.js';
import { Link } from '../../navigation/breadcrumbs.js';
import { useControllable } from '../../kit/controllable.js';
import { useSay } from '../../provider/language.js';

export interface NavbarContextValue {
  readonly isMenuOpen: boolean;
  readonly setMenuOpen: (open: boolean) => void;
  readonly isHidden: boolean;
  readonly size: ControlSize;
  readonly navigate?: (href: string) => void;
}

const NavbarContext = React.createContext<NavbarContextValue | null>(null);

export function useNavbar(): NavbarContextValue | null {
  return React.useContext(NavbarContext);
}

export interface NavbarProps {
  readonly id?: string;
  readonly position?: 'static' | 'sticky' | 'floating';
  readonly size?: ControlSize;
  readonly maxWidth?: number;
  readonly height?: number;
  readonly hideOnScroll?: boolean;
  readonly isMenuOpen?: boolean;
  readonly defaultMenuOpen?: boolean;
  readonly onMenuOpenChange?: (open: boolean) => void;
  readonly navigate?: (href: string) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function NavbarRoot({
  id,
  position = 'sticky',
  size = 'md',
  maxWidth,
  height,
  isMenuOpen: controlledOpen,
  defaultMenuOpen = false,
  onMenuOpenChange,
  navigate,
  className,
  style,
  children,
}: NavbarProps): React.ReactElement {
  const [isMenuOpen, setMenuOpen] = useControllable(
    controlledOpen,
    defaultMenuOpen,
    onMenuOpenChange,
  );
  const h = height ?? (size === 'sm' ? 48 : size === 'lg' ? 64 : 56);
  return (
    <NavbarContext.Provider value={{ isMenuOpen, setMenuOpen, isHidden: false, size, navigate }}>
      <Stack
        id={id}
        semantic="nav"
        gapPx={0}
        className={className}
        dataKind="navbar"
        style={composeStyles(
          {
            layout: {
              width: pct(100),
              ...(maxWidth ? { maxWidth: px(maxWidth) } : {}),
              minHeight: px(h),
              position: position === 'sticky' ? 'sticky' : 'relative',
              ...(position === 'sticky' ? { inset: { top: px(0) }, zIndex: 300 } : {}),
              ...(position === 'floating' ? { margin: insets(8) } : {}),
            },
            material: new SolidMaterial(colorToken('surface')),
            corners: corners(position === 'floating' ? 14 : 0),
            border: {
              width: position === 'floating' ? 1 : 0,
              style: 'solid',
              color: position === 'floating' ? colorToken('border') : transparentColor,
              ...(position !== 'floating'
                ? { sides: { bottom: { width: 1, color: colorToken('borderSubtle') } } }
                : {}),
            },
          },
          style,
        )}
      >
        {children}
      </Stack>
    </NavbarContext.Provider>
  );
}

export function NavbarHeader({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const nav = React.useContext(NavbarContext);
  const h = nav?.size === 'sm' ? 48 : nav?.size === 'lg' ? 64 : 56;
  return (
    <Row
      justify="between"
      align="center"
      gapPx={12}
      className={className}
      dataKind="navbar-header"
      style={composeStyles(
        { layout: { width: pct(100), minHeight: px(h), padding: insets(0, 16) } },
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function NavbarBrand({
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
      dataKind="navbar-brand"
      style={composeStyles({ layout: { flexShrink: 0 } }, style)}
    >
      {children}
    </Row>
  );
}

export function NavbarContent({
  justify = 'start',
  className,
  style,
  children,
}: {
  readonly justify?: 'start' | 'center' | 'end';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      align="center"
      justify={justify}
      gapPx={12}
      className={className}
      dataKind="navbar-content"
      style={style}
    >
      {children}
    </Row>
  );
}

export function NavbarItem({
  href,
  isCurrent = false,
  onPress,
  className,
  style,
  children,
}: {
  readonly href?: string;
  readonly isCurrent?: boolean;
  readonly onPress?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const nav = React.useContext(NavbarContext);
  if (href) {
    return (
      <Link
        href={nav?.navigate ? undefined : href}
        onPress={() => {
          if (nav?.navigate) nav.navigate(href);
          onPress?.();
        }}
        className={className}
        style={composeStyles(
          {
            layout: { padding: insets(6, 10) },
            corners: corners(8),
            material: new SolidMaterial(
              isCurrent ? colorToken('selectionHighlight') : transparentColor,
            ),
            typography: {
              size: 13.5,
              weight: isCurrent ? 600 : 500,
              color: isCurrent ? colorToken('accent') : colorToken('textPrimary'),
            },
          },
          style,
        )}
      >
        {children}
      </Link>
    );
  }
  return (
    <Box
      className={className}
      dataKind="navbar-item"
      dataAttrs={{ current: isCurrent ? 'page' : undefined }}
      style={style}
    >
      {children}
    </Box>
  );
}

export function NavbarLabel({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={13.5} weight={600} tone="primary" className={className} style={style}>
      {children}
    </Text>
  );
}

export function NavbarSeparator({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Separator
      isDecorative
      orientation="vertical"
      className={className}
      style={composeStyles({ layout: { height: px(18) } }, style)}
    />
  );
}

export function NavbarSpacer(): React.ReactElement {
  return <Box style={{ layout: { flexGrow: 1 } }} />;
}

export function NavbarMenuToggle({
  srLabel: ownSrLabel,
  className,
  style,
}: {
  readonly srLabel?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const srLabel = ownSrLabel ?? t('Toggle navigation menu');
  const nav = React.useContext(NavbarContext);
  return (
    <Pressable
      ariaLabel={srLabel}
      ariaExpanded={nav?.isMenuOpen}
      className={className}
      dataKind="navbar-menu-toggle"
      onActivate={() => nav?.setMenuOpen(!nav.isMenuOpen)}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(32),
            height: px(32),
          },
          material: new SolidMaterial(transparentColor),
          corners: corners(8),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: 'pointer',
        },
        style,
      )}
    >
      <KgxIcon name={nav?.isMenuOpen ? 'close' : 'menu'} size={16} strokeWidth={1.7} />
    </Pressable>
  );
}

export function NavbarMenu({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const nav = React.useContext(NavbarContext);
  if (!nav?.isMenuOpen) return null;
  return (
    <Stack
      gapPx={4}
      className={className}
      dataKind="navbar-menu"
      style={composeStyles(
        {
          layout: { width: pct(100), padding: insets(12, 16) },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides: { top: { width: 1, color: colorToken('borderSubtle') } },
          },
        },
        style,
      )}
    >
      {children}
    </Stack>
  );
}

export function NavbarMenuItem({
  href,
  isCurrent = false,
  onPress,
  className,
  style,
  children,
}: {
  readonly href?: string;
  readonly isCurrent?: boolean;
  readonly onPress?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const nav = React.useContext(NavbarContext);
  return (
    <Pressable
      className={className}
      onActivate={() => {
        if (href && nav?.navigate) nav.navigate(href);
        onPress?.();
        nav?.setMenuOpen(false);
      }}
      style={composeStyles(
        {
          layout: { width: pct(100), padding: insets(8, 10) },
          material: new SolidMaterial(
            isCurrent ? colorToken('selectionHighlight') : transparentColor,
          ),
          corners: corners(8),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: 'pointer',
        },
        style,
      )}
    >
      <Text size={14} weight={isCurrent ? 600 : 500} tone={isCurrent ? 'accent' : 'primary'}>
        {children}
      </Text>
    </Pressable>
  );
}

export const Navbar = Object.assign(NavbarRoot, {
  Header: NavbarHeader,
  Brand: NavbarBrand,
  Content: NavbarContent,
  Item: NavbarItem,
  Label: NavbarLabel,
  Separator: NavbarSeparator,
  Spacer: NavbarSpacer,
  MenuToggle: NavbarMenuToggle,
  Menu: NavbarMenu,
  MenuItem: NavbarMenuItem,
});
