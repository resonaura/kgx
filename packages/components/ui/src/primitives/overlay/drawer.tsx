/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { sheetContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Heading, Row, ScrollView, Stack } from '../elements.js';
import { CloseButton } from '../kit/button/close.js';
import { useControllable } from '../kit/controllable.js';
import { useModalSpringPresence } from '../kit/alert.js';
import type { OverlayState } from './state.js';
import { useSay } from '../provider/language.js';

export type DrawerPlacement = 'left' | 'right' | 'top' | 'bottom';
export type BackdropVariant = 'opaque' | 'blur' | 'transparent';

interface DrawerCtx {
  readonly open: boolean;
  readonly shown: boolean;
  readonly progress: number;
  readonly setOpen: (open: boolean) => void;
  readonly placement: DrawerPlacement;
  readonly isDismissable: boolean;
  readonly isKeyboardDismissDisabled: boolean;
  readonly backdropVariant: BackdropVariant;
}

const DrawerContext = React.createContext<DrawerCtx | null>(null);

export interface DrawerProps {
  readonly id?: string;
  readonly state?: OverlayState;
  readonly isOpen?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly placement?: DrawerPlacement;
  readonly variant?: BackdropVariant;
  readonly isDismissable?: boolean;
  readonly isKeyboardDismissDisabled?: boolean;
  readonly children?: React.ReactNode;
}

function DrawerRoot({
  state,
  isOpen: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  placement = 'right',
  variant = 'opaque',
  isDismissable = true,
  isKeyboardDismissDisabled = false,
  children,
}: DrawerProps): React.ReactElement {
  const ctx = useKgxUi();
  const [localOpen, setLocalOpen] = useControllable(
    state?.isOpen ?? controlledOpen,
    defaultOpen,
    (next) => {
      state?.setOpen(next);
      onOpenChange?.(next);
    },
  );
  const open = state ? state.isOpen : localOpen;
  const setOpen = state ? state.setOpen : setLocalOpen;
  const { shown, progress } = useModalSpringPresence(open, ctx.viewport.reducedMotion);

  React.useEffect(() => {
    if (!open || isKeyboardDismissDisabled) return undefined;
    return ctx.host.subscribeEscape?.(() => setOpen(false));
  }, [ctx.host, isKeyboardDismissDisabled, open, setOpen]);

  return (
    <DrawerContext.Provider
      value={{
        open,
        shown,
        progress,
        setOpen,
        placement,
        isDismissable,
        isKeyboardDismissDisabled,
        backdropVariant: variant,
      }}
    >
      {children}
    </DrawerContext.Provider>
  );
}

export function DrawerTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const drawer = React.useContext(DrawerContext);
  return (
    <Box
      className={className}
      dataKind="drawer-trigger"
      onPress={() => drawer?.setOpen(true)}
      style={composeStyles({ layout: { display: 'inline-flex' } }, style)}
    >
      {children}
    </Box>
  );
}

export function DrawerBackdrop({
  variant: explicitVariant,
  isDismissable: explicitDismissable,
  className,
  style,
  children,
}: {
  readonly variant?: BackdropVariant;
  readonly isDismissable?: boolean;
  readonly isKeyboardDismissDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const ctx = useKgxUi();
  const drawer = React.useContext(DrawerContext);
  if (!drawer?.shown) return null;
  const variant = explicitVariant ?? drawer.backdropVariant;
  const dismissable = explicitDismissable ?? drawer.isDismissable;
  const scrim =
    variant === 'transparent'
      ? transparentColor
      : rgba(0, 0, 0, Number((0.42 * drawer.progress).toFixed(3)));

  const justify =
    drawer.placement === 'right' ? 'end' : drawer.placement === 'left' ? 'start' : 'center';
  const align =
    drawer.placement === 'bottom' ? 'end' : drawer.placement === 'top' ? 'start' : 'stretch';

  const node = (
    <Box
      className={className}
      dataKind="drawer-backdrop"
      onBackdropPress={() => {
        if (dismissable) drawer.setOpen(false);
      }}
      style={composeStyles(
        {
          layout: {
            position: 'fixed',
            inset: insets(0),
            display: 'flex',
            direction: 'row',
            justifyContent: justify,
            alignItems: align,
            zIndex: 600,
          },
          material: new SolidMaterial(scrim),
        },
        style,
      )}
    >
      {children}
    </Box>
  );
  return <>{ctx.portal ? ctx.portal(node) : node}</>;
}

export function DrawerContent({
  placement: explicitPlacement,
  className,
  style,
  children,
}: {
  readonly placement?: DrawerPlacement;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const drawer = React.useContext(DrawerContext);
  const skin = useSkin(sheetContract.name);
  const placement = explicitPlacement ?? drawer?.placement ?? 'right';
  const horizontal = placement === 'left' || placement === 'right';
  const progress = drawer?.progress ?? 1;
  const shift = (1 - progress) * 28;
  const transform =
    placement === 'right'
      ? { translateX: shift }
      : placement === 'left'
        ? { translateX: -shift }
        : placement === 'top'
          ? { translateY: -shift }
          : { translateY: shift };

  return (
    <Box
      stopPropagation
      className={className}
      dataKind="drawer-content"
      style={composeStyles(
        skin.style(
          'surface',
          {
            layout: {
              display: 'flex',
              direction: 'column',
              width: horizontal ? px(360) : pct(100),
              maxWidth: pct(100),
              height: horizontal ? pct(100) : undefined,
              maxHeight: horizontal ? pct(100) : pct(85),
              padding: insets(16),
              overflow: 'hidden',
            },
            material: new SolidMaterial(colorToken('surfaceElevated')),
            corners: corners(theme.palette.radii.panel),
            border: { width: 1, style: 'solid', color: colorToken('border') },
            opacity: progress,
            transform,
          },
          ['overlay', 'surface'],
        ),
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function DrawerDialog({
  role = 'dialog',
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: {
  readonly role?: 'dialog' | 'alertdialog';
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      role={role}
      ariaModal
      ariaLabel={ariaLabel}
      gapPx={12}
      className={className}
      dataKind="drawer-dialog"
      style={composeStyles({ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }, style)}
    >
      {children}
    </Stack>
  );
}

export function DrawerHandle({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Row
      justify="center"
      className={className}
      style={composeStyles({ layout: { padding: insets(0, 0, 8, 0) } }, style)}
    >
      <Box
        ariaHidden
        style={{
          layout: { width: px(36), height: px(4) },
          material: new SolidMaterial(colorToken('border')),
          corners: corners(999, 'round'),
        }}
      />
    </Row>
  );
}

export function DrawerHeader({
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
      justify="between"
      align="center"
      gapPx={8}
      className={className}
      dataKind="drawer-header"
      style={style}
    >
      {children}
    </Row>
  );
}

export function DrawerHeading({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Heading level={3} size={17} weight={600} className={className} style={style}>
      {children}
    </Heading>
  );
}

export function DrawerBody({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <ScrollView
      className={className}
      style={composeStyles({ layout: { flexGrow: 1, minHeight: px(0) } }, style)}
    >
      <Stack gapPx={10}>{children}</Stack>
    </ScrollView>
  );
}

export function DrawerFooter({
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
      justify="end"
      align="center"
      gapPx={8}
      className={className}
      dataKind="drawer-footer"
      style={composeStyles({ layout: { padding: insets(8, 0, 0, 0) } }, style)}
    >
      {children}
    </Row>
  );
}

export function DrawerCloseTrigger({
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: {
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Close drawer');
  const drawer = React.useContext(DrawerContext);
  return (
    <CloseButton
      aria-label={ariaLabel}
      className={className}
      style={style}
      onPress={() => drawer?.setOpen(false)}
    >
      {children}
    </CloseButton>
  );
}

export const Drawer = Object.assign(DrawerRoot, {
  Trigger: DrawerTrigger,
  Backdrop: DrawerBackdrop,
  Content: DrawerContent,
  Dialog: DrawerDialog,
  Handle: DrawerHandle,
  Header: DrawerHeader,
  Heading: DrawerHeading,
  Body: DrawerBody,
  Footer: DrawerFooter,
  CloseTrigger: DrawerCloseTrigger,
});
