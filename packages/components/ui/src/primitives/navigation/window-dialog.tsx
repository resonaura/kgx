/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { px } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Button } from '../kit/button.js';
import { useControllable } from '../kit/controllable.js';
import { Modal, type ModalProps } from '../kit/modal.js';
import { useSay } from '../provider/language.js';

export interface WindowDialogProps extends Omit<ModalProps, 'footer' | 'title'> {
  readonly title: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly destructive?: boolean;
  readonly confirmDisabled?: boolean;
  readonly onConfirm: () => void;
  readonly onCancel?: () => void;
}

/** Controlled or uncontrolled confirmation window. All dismiss paths are cancellations. */
export function WindowDialog({
  title,
  open: controlled,
  defaultOpen = false,
  onOpenChange,
  onConfirm,
  onCancel,
  confirmLabel: ownConfirmLabel,
  cancelLabel: ownCancelLabel,
  confirmDisabled,
  destructive,
  style,
  children,
  ...rest
}: WindowDialogProps) {
  const t = useSay();
  const confirmLabel = ownConfirmLabel ?? t('OK');
  const cancelLabel = ownCancelLabel ?? t('Cancel');
  const [open, setOpen] = useControllable(controlled, defaultOpen, onOpenChange);
  const cancel = () => {
    if (open) {
      onCancel?.();
      setOpen(false);
    }
  };
  const confirm = () => {
    if (open && !confirmDisabled) {
      onConfirm();
      setOpen(false);
    }
  };
  return (
    <Modal
      {...rest}
      title={title}
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : cancel())}
      style={composeStyles({ layout: { maxWidth: px(420) } }, style)}
      footer={
        <>
          <Button size="md" variant="plain" onClick={cancel}>
            {cancelLabel}
          </Button>
          <Button
            size="md"
            variant="filled"
            destructive={destructive}
            disabled={confirmDisabled}
            onClick={confirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
