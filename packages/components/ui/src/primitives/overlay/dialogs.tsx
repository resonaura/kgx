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
  createDialogVibrancyMaterial,
  DialogDragFrame,
  useSystemDialogPortal,
} from '../kit/popup/dialog-surface.js';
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
import { DialogCompoundContext, MODAL_WIDTH, type DialogCompoundCtx } from './dialog/context.js';
import type { OverlayState } from './state.js';
import { useSay } from '../provider/language.js';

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

function useCompoundDialogState(props: {
  readonly state?: OverlayState;
  readonly isOpen?: boolean;
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly size: DialogCompoundCtx['size'];
  readonly placement: DialogCompoundCtx['placement'];
  readonly variant: BackdropVariant;
  readonly isDismissable: boolean;
  readonly isKeyboardDismissDisabled: boolean;
  readonly status?: AlertStatus;
}): DialogCompoundCtx {
  const ctx = useKgxUi();
  const { state, isOpen, open: openProp, defaultOpen = false, onOpenChange } = props;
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
    if (!open || props.isKeyboardDismissDisabled) return undefined;
    return ctx.host.subscribeEscape?.(() => setOpen(false));
  }, [ctx.host, open, props.isKeyboardDismissDisabled, setOpen]);
  return {
    open,
    shown,
    progress,
    setOpen,
    size: props.size,
    placement: props.placement,
    variant: props.variant,
    isDismissable: props.isDismissable,
    isKeyboardDismissDisabled: props.isKeyboardDismissDisabled,
    ...(props.status !== undefined ? { status: props.status } : {}),
  };
}

function ModalRoot(props: CompoundModalProps): React.ReactElement {
  const isCompound =
    hasCompoundBackdrop(props.children) || props.state !== undefined || props.isOpen !== undefined;
  const compound = useCompoundDialogState({
    ...props,
    size: props.size ?? 'md',
    placement: props.placement ?? 'center',
    variant: props.variant ?? 'opaque',
    isDismissable: props.isDismissable ?? true,
    isKeyboardDismissDisabled: props.isKeyboardDismissDisabled ?? false,
  });
  if (!isCompound) {
    const kitSize =
      props.size === 'sm' || props.size === 'md' || props.size === 'lg' ? props.size : undefined;
    return <KitModal {...props} size={kitSize} />;
  }
  return (
    <DialogCompoundContext.Provider value={compound}>
      {props.children}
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
  const isCompound =
    hasCompoundBackdrop(props.children) || props.state !== undefined || props.isOpen !== undefined;
  const compound = useCompoundDialogState({
    ...props,
    status: props.status ?? 'danger',
    size: props.size ?? 'sm',
    placement: props.placement ?? 'center',
    variant: props.variant ?? 'opaque',
    isDismissable: props.isDismissable ?? false,
    isKeyboardDismissDisabled: props.isKeyboardDismissDisabled ?? false,
  });
  if (!isCompound) return <KitAlertDialog {...props} />;
  return (
    <DialogCompoundContext.Provider value={compound}>
      {props.children}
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
  const autoId = React.useId();
  const shown = Boolean(dlg?.shown);
  const dismissable = explicitDismissable ?? dlg?.isDismissable ?? false;
  const maxWidth = dlg ? MODAL_WIDTH[dlg.size] : undefined;
  const hosted = useSystemDialogPortal(
    shown && dlg
      ? {
          id: autoId,
          kind: dlg.status ? 'alert' : 'modal',
          dismissible: dismissable,
          maxWidth,
          onClose: () => dlg.setOpen(false),
          render: (handle) => (
            <DialogDragFrame handle={handle} maxWidthPx={maxWidth}>
              <DialogCompoundContext.Provider value={dlg}>
                {children}
              </DialogCompoundContext.Provider>
            </DialogDragFrame>
          ),
        }
      : null,
  );
  if (!shown || !dlg || hosted) return null;
  const variant = explicitVariant ?? dlg.variant;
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
      <DialogDragFrame maxWidthPx={maxWidth}>{children}</DialogDragFrame>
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
  const { theme, viewport } = useKgxUi();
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
            material: createDialogVibrancyMaterial(theme, viewport.reducedTransparency),
            corners: corners(theme.palette.radii.panel),
            border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
            shadows: [{ offsetX: 0, offsetY: 18, blurRadius: 48, color: colorToken('shadow') }],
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
  const ariaLabel = ownAriaLabel ?? t('Close');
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
