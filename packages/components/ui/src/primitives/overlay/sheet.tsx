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
  type UiStyleSpec,
} from '@kgx/ir';
import { sheetContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Row, ScrollView, Stack } from '../elements.js';
import { CloseButton } from '../kit/button/close.js';
import { useControllable } from '../kit/controllable.js';
import { useModalSpringPresence } from '../kit/alert.js';
import { ModalFooter, ModalHeader } from '../kit/modal.js';
import { Sheet as KitSheet, type SheetProps as KitSheetProps } from '../kit/sheet.js';
import type { BackdropVariant } from './drawer.js';
import { DialogHeading } from './dialogs.js';
import { useSay } from '../provider/language.js';

interface SheetCompoundCtx {
  readonly open: boolean;
  readonly shown: boolean;
  readonly progress: number;
  readonly setOpen: (open: boolean) => void;
  readonly placement: 'bottom' | 'top' | 'left' | 'right';
  readonly isDismissable: boolean;
  readonly isDetached: boolean;
}

const SheetCompoundContext = React.createContext<SheetCompoundCtx | null>(null);

export interface CompoundSheetProps extends KitSheetProps {
  readonly isOpen?: boolean;
  readonly placement?: 'bottom' | 'top' | 'left' | 'right';
  readonly isDismissable?: boolean;
  readonly isDetached?: boolean;
  readonly onClose?: () => void;
}

function hasSheetCompoundParts(children: React.ReactNode): boolean {
  let found = false;
  React.Children.forEach(children, (child) => {
    if (
      React.isValidElement(child) &&
      (child.type === SheetBackdrop || child.type === SheetTrigger)
    ) {
      found = true;
    }
  });
  return found;
}

function SheetRoot(props: CompoundSheetProps): React.ReactElement | null {
  const ctx = useKgxUi();
  const isCompound = hasSheetCompoundParts(props.children) || props.isOpen !== undefined;
  if (!isCompound) return <KitSheet {...props} />;
  const {
    isOpen,
    open: openProp,
    defaultOpen = false,
    onOpenChange,
    onClose,
    placement = 'bottom',
    isDismissable = true,
    isDetached = false,
    children,
  } = props;
  const [open, setOpen] = useControllable(isOpen ?? openProp, defaultOpen, (next) => {
    onOpenChange?.(next);
    if (!next) onClose?.();
  });
  const { shown, progress } = useModalSpringPresence(open, ctx.viewport.reducedMotion);

  React.useEffect(() => {
    if (!open || !isDismissable) return undefined;
    return ctx.host.subscribeEscape?.(() => setOpen(false));
  }, [ctx.host, isDismissable, open, setOpen]);

  return (
    <SheetCompoundContext.Provider
      value={{ open, shown, progress, setOpen, placement, isDismissable, isDetached }}
    >
      {children}
    </SheetCompoundContext.Provider>
  );
}

export function SheetTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const sh = React.useContext(SheetCompoundContext);
  return (
    <Box
      className={className}
      dataKind="sheet-trigger"
      onPress={() => sh?.setOpen(true)}
      style={composeStyles({ layout: { display: 'inline-flex' } }, style)}
    >
      {children}
    </Box>
  );
}

export function SheetClose({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const sh = React.useContext(SheetCompoundContext);
  return (
    <Box
      className={className}
      dataKind="sheet-close"
      onPress={() => sh?.setOpen(false)}
      style={composeStyles({ layout: { display: 'inline-flex' } }, style)}
    >
      {children}
    </Box>
  );
}

export function SheetBackdrop({
  className,
  style,
  children,
}: {
  readonly variant?: BackdropVariant;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const ctx = useKgxUi();
  const sh = React.useContext(SheetCompoundContext);
  if (!sh?.shown) return null;
  const node = (
    <Box
      className={className}
      dataKind="sheet-backdrop"
      onBackdropPress={() => {
        if (sh.isDismissable) sh.setOpen(false);
      }}
      style={composeStyles(
        {
          layout: {
            position: 'fixed',
            inset: insets(0),
            display: 'flex',
            direction: 'column',
            justifyContent: sh.placement === 'top' ? 'start' : 'end',
            alignItems: 'center',
            padding: sh.isDetached ? insets(16) : insets(0),
            zIndex: 620,
          },
          material: new SolidMaterial(rgba(0, 0, 0, Number((0.42 * sh.progress).toFixed(3)))),
        },
        style,
      )}
    >
      {children}
    </Box>
  );
  return <>{ctx.portal ? ctx.portal(node) : node}</>;
}

export function SheetContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const sh = React.useContext(SheetCompoundContext);
  const skin = useSkin(sheetContract.name);
  const progress = sh?.progress ?? 1;
  return (
    <Box
      stopPropagation
      className={className}
      dataKind="sheet-content"
      style={composeStyles(
        skin.style(
          'surface',
          {
            layout: {
              display: 'flex',
              direction: 'column',
              width: pct(100),
              maxWidth: px(560),
              maxHeight: pct(88),
              padding: insets(16),
              overflow: 'hidden',
            },
            material: new SolidMaterial(colorToken('surfaceElevated')),
            corners: corners(theme.palette.radii.panel),
            border: { width: 1, style: 'solid', color: colorToken('border') },
            opacity: progress,
            transform: { translateY: (1 - progress) * 28 },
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

export function SheetDialog({
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: {
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      role="dialog"
      ariaModal
      ariaLabel={ariaLabel}
      gapPx={12}
      className={className}
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      {children}
    </Stack>
  );
}

export function SheetHandle({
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
          layout: { width: px(40), height: px(4) },
          material: new SolidMaterial(colorToken('border')),
          corners: corners(999, 'round'),
        }}
      />
    </Row>
  );
}

export function SheetBody({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <ScrollView className={className} style={composeStyles({ layout: { flexGrow: 1 } }, style)}>
      <Stack gapPx={10}>{children}</Stack>
    </ScrollView>
  );
}

export function SheetCloseTrigger({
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
  const ariaLabel = ownAriaLabel ?? t('Close sheet');
  const sh = React.useContext(SheetCompoundContext);
  return (
    <CloseButton
      aria-label={ariaLabel}
      className={className}
      style={style}
      onPress={() => sh?.setOpen(false)}
    >
      {children}
    </CloseButton>
  );
}

export const Sheet = Object.assign(SheetRoot, {
  Root: SheetRoot,
  NestedRoot: SheetRoot,
  Trigger: SheetTrigger,
  Close: SheetClose,
  Backdrop: SheetBackdrop,
  Content: SheetContent,
  Dialog: SheetDialog,
  Header: ModalHeader,
  Heading: DialogHeading,
  Body: SheetBody,
  Footer: ModalFooter,
  Handle: SheetHandle,
  CloseTrigger: SheetCloseTrigger,
});
