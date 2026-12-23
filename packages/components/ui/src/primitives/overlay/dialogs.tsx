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
  type SemanticColorToken,
  type UiStyleSpec,
} from '@kgx/ir';
import { dialogContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Heading, Stack } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { CloseButton } from '../kit/button/close.js';
import { useControllable } from '../kit/controllable.js';
import {
  AlertDialog as KitAlertDialog,
  useModalSpringPresence,
  type AlertDialogProps as KitAlertDialogProps,
} from '../kit/alert.js';
import {
  Modal as KitModal,
  ModalAction,
  ModalBody,
  ModalClose,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  type ModalProps as KitModalProps,
} from '../kit/modal.js';
import type { AlertStatus } from '../feedback/alert.js';
import type { BackdropVariant } from './drawer.js';
import type { OverlayState } from './state.js';

interface DialogCompoundCtx {
  readonly open: boolean;
  readonly shown: boolean;
  readonly progress: number;
  readonly setOpen: (open: boolean) => void;
  readonly size: 'xs' | 'sm' | 'md' | 'lg' | 'cover' | 'full';
  readonly placement: 'auto' | 'top' | 'center' | 'bottom';
  readonly variant: BackdropVariant;
  readonly isDismissable: boolean;
  readonly isKeyboardDismissDisabled: boolean;
  readonly status?: AlertStatus;
}

const DialogCompoundContext = React.createContext<DialogCompoundCtx | null>(null);

const MODAL_WIDTH: Readonly<Record<DialogCompoundCtx['size'], number | undefined>> = {
  xs: 320,
  sm: 400,
  md: 480,
  lg: 640,
  cover: undefined,
  full: undefined,
};

function hasCompoundBackdrop(children: React.ReactNode): boolean {
  let found = false;
  React.Children.forEach(children, (child) => {
    if (
      React.isValidElement(child) &&
      (child.type === DialogBackdrop || child.type === DialogTrigger)
    ) {
      found = true;
    }
  });
  return found;
}

export interface CompoundModalProps extends Omit<KitModalProps, 'size'> {
  readonly state?: OverlayState;
  readonly isOpen?: boolean;
  readonly size?: 'xs' | 'sm' | 'md' | 'lg' | 'cover' | 'full';
  readonly placement?: 'auto' | 'top' | 'center' | 'bottom';
  readonly scroll?: 'inside' | 'outside';
  readonly variant?: BackdropVariant;
  readonly isDismissable?: boolean;
  readonly isKeyboardDismissDisabled?: boolean;
}

function ModalRoot(props: CompoundModalProps): React.ReactElement {
  const ctx = useKgxUi();
  const isCompound =
    hasCompoundBackdrop(props.children) || props.state !== undefined || props.isOpen !== undefined;
  if (!isCompound) {
    const kitSize =
      props.size === 'sm' || props.size === 'md' || props.size === 'lg' ? props.size : undefined;
    return <KitModal {...props} size={kitSize} />;
  }
  const {
    state,
    isOpen,
    open: openProp,
    defaultOpen = false,
    onOpenChange,
    size = 'md',
    placement = 'center',
    variant = 'opaque',
    isDismissable = true,
    isKeyboardDismissDisabled = false,
    children,
  } = props;
  const [localOpen, setLocalOpen] = useControllable(
    state?.isOpen ?? isOpen ?? openProp,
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
    <DialogCompoundContext.Provider
      value={{
        open,
        shown,
        progress,
        setOpen,
        size,
        placement,
        variant,
        isDismissable,
        isKeyboardDismissDisabled,
      }}
    >
      {children}
    </DialogCompoundContext.Provider>
  );
}

export interface CompoundAlertDialogProps extends KitAlertDialogProps {
  readonly state?: OverlayState;
  readonly isOpen?: boolean;
  readonly status?: AlertStatus;
  readonly size?: 'xs' | 'sm' | 'md' | 'lg' | 'cover' | 'full';
  readonly placement?: 'auto' | 'top' | 'center' | 'bottom';
  readonly variant?: BackdropVariant;
  readonly isDismissable?: boolean;
  readonly isKeyboardDismissDisabled?: boolean;
}

function AlertDialogRoot(props: CompoundAlertDialogProps): React.ReactElement {
  const ctx = useKgxUi();
  const isCompound =
    hasCompoundBackdrop(props.children) || props.state !== undefined || props.isOpen !== undefined;
  if (!isCompound) return <KitAlertDialog {...props} />;
  const {
    state,
    isOpen,
    open: openProp,
    defaultOpen = false,
    onOpenChange,
    status = 'danger',
    size = 'sm',
    placement = 'center',
    variant = 'opaque',
    isDismissable = false,
    isKeyboardDismissDisabled = false,
    children,
  } = props;
  const [localOpen, setLocalOpen] = useControllable(
    state?.isOpen ?? isOpen ?? openProp,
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
    <DialogCompoundContext.Provider
      value={{
        open,
        shown,
        progress,
        setOpen,
        size,
        placement,
        variant,
        isDismissable,
        isKeyboardDismissDisabled,
        status,
      }}
    >
      {children}
    </DialogCompoundContext.Provider>
  );
}

export function DialogTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const dlg = React.useContext(DialogCompoundContext);
  return (
    <Box
      className={className}
      dataKind="dialog-trigger"
      onPress={() => dlg?.setOpen(true)}
      style={composeStyles({ layout: { display: 'inline-flex' } }, style)}
    >
      {children}
    </Box>
  );
}

export function DialogBackdrop({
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
  const dlg = React.useContext(DialogCompoundContext);
  if (!dlg?.shown) return null;
  const variant = explicitVariant ?? dlg.variant;
  const dismissable = explicitDismissable ?? dlg.isDismissable;
  const scrim =
    variant === 'transparent'
      ? transparentColor
      : rgba(0, 0, 0, Number((0.44 * dlg.progress).toFixed(3)));
  const align = dlg.placement === 'top' ? 'start' : dlg.placement === 'bottom' ? 'end' : 'center';

  const node = (
    <Box
      className={className}
      dataKind="dialog-backdrop"
      onBackdropPress={() => {
        if (dismissable) dlg.setOpen(false);
      }}
      style={composeStyles(
        {
          layout: {
            position: 'fixed',
            inset: insets(0),
            display: 'flex',
            direction: 'row',
            alignItems: align,
            justifyContent: 'center',
            padding: insets(20),
            zIndex: 650,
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

export function DialogContainer({
  size: explicitSize,
  className,
  style,
  children,
}: {
  readonly size?: DialogCompoundCtx['size'];
  readonly placement?: DialogCompoundCtx['placement'];
  readonly scroll?: 'inside' | 'outside';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const dlg = React.useContext(DialogCompoundContext);
  const skin = useSkin(dialogContract.name, { kind: dlg?.status ? 'alert' : 'modal' });
  const size = explicitSize ?? dlg?.size ?? 'md';
  const maxW = MODAL_WIDTH[size];
  const progress = dlg?.progress ?? 1;

  return (
    <Box
      stopPropagation
      className={className}
      dataKind="dialog-container"
      style={composeStyles(
        skin.style(
          'surface',
          {
            layout: {
              display: 'flex',
              direction: 'column',
              width: maxW ? px(maxW) : pct(100),
              maxWidth: pct(100),
              maxHeight: pct(90),
              padding: insets(20),
              overflow: 'hidden',
            },
            material: new SolidMaterial(colorToken('surfaceElevated')),
            corners: corners(theme.palette.radii.panel),
            border: { width: 1, style: 'solid', color: colorToken('border') },
            opacity: progress,
            transform: { scale: Number((0.94 + 0.06 * progress).toFixed(3)) },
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

export function DialogContent({
  role,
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
  const dlg = React.useContext(DialogCompoundContext);
  return (
    <Stack
      role={role ?? (dlg?.status ? 'alertdialog' : 'dialog')}
      ariaModal
      ariaLabel={ariaLabel}
      gapPx={12}
      className={className}
      dataKind="dialog-content"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      {children}
    </Stack>
  );
}

export function DialogHeading({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const title = useSkin(dialogContract.name).style('title', {});
  return (
    <Heading
      level={3}
      size={17}
      weight={600}
      className={className}
      style={composeStyles(title, style)}
    >
      {children}
    </Heading>
  );
}

const STATUS_ICON_COLOR: Readonly<Record<AlertStatus, SemanticColorToken>> = {
  default: 'textSecondary',
  accent: 'accent',
  success: 'success',
  warning: 'warning',
  danger: 'critical',
};

export function AlertDialogIcon({
  status: explicitStatus,
  className,
  style,
  children,
}: {
  readonly status?: AlertStatus;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const dlg = React.useContext(DialogCompoundContext);
  const st = explicitStatus ?? dlg?.status ?? 'danger';
  const token = STATUS_ICON_COLOR[st];
  const iconName =
    st === 'success'
      ? 'success'
      : st === 'warning'
        ? 'warning'
        : st === 'danger'
          ? 'danger'
          : 'info';
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="alert-dialog-icon"
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(36),
            height: px(36),
          },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(999, 'round'),
          typography: { color: colorToken(token) },
        },
        style,
      )}
    >
      {children ?? <KgxIcon name={iconName} size={18} strokeWidth={1.85} />}
    </Box>
  );
}

export function DialogCloseTrigger({
  'aria-label': ariaLabel = 'Close',
  className,
  style,
  children,
}: {
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const dlg = React.useContext(DialogCompoundContext);
  return (
    <CloseButton
      aria-label={ariaLabel}
      className={className}
      style={style}
      onPress={() => dlg?.setOpen(false)}
    >
      {children}
    </CloseButton>
  );
}

export const Modal = Object.assign(ModalRoot, {
  Trigger: DialogTrigger,
  Backdrop: DialogBackdrop,
  Container: DialogContainer,
  Dialog: DialogContent,
  Header: ModalHeader,
  Heading: DialogHeading,
  Title: ModalTitle,
  Body: ModalBody,
  Footer: ModalFooter,
  Action: ModalAction,
  Close: ModalClose,
  CloseTrigger: DialogCloseTrigger,
});

export const AlertDialog = Object.assign(AlertDialogRoot, {
  Trigger: DialogTrigger,
  Backdrop: DialogBackdrop,
  Container: DialogContainer,
  Dialog: DialogContent,
  Header: ModalHeader,
  Heading: DialogHeading,
  Body: ModalBody,
  Footer: ModalFooter,
  Icon: AlertDialogIcon,
  CloseTrigger: DialogCloseTrigger,
});
