/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import { AlertDialog, Box, Button, Row, Stack } from '@kgx/ui';
import { useLocalize } from '../locale/i18n.js';

interface AskProps {
  readonly title: string;
  readonly description?: string;
  readonly confirm: string;
  readonly cancel?: string;
  readonly destructive?: boolean;
  readonly disabled?: boolean;
  readonly width?: number;
  /** How high the window is, for a question with much in it: the middle of it scrolls. */
  readonly within?: number;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
  readonly children?: React.ReactNode;
}

/** A question with one answer and the way out. */
export function Ask(props: AskProps) {
  const {
    title,
    description,
    confirm,
    cancel = 'Cancel',
    destructive,
    disabled,
    onConfirm,
    onClose,
    children,
    width,
    within,
  } = props;
  const localize = useLocalize();
  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      description={description}
      {...(width === undefined ? {} : { style: { layout: { maxWidth: px(width) } } })}
      actions={
        <Row justify="end">
          <Button onClick={onClose}>{localize(cancel)}</Button>
          <Button
            variant="primary"
            destructive={destructive}
            disabled={disabled}
            onClick={onConfirm}
          >
            {localize(confirm)}
          </Button>
        </Row>
      }
    >
      {within === undefined ? (
        children
      ) : (
        <Box
          style={{
            layout: {
              // The title, the buttons and the space around them.
              maxHeight: px(Math.max(120, within - 190)),
              margin: insets(0, -20),
              padding: insets(0, 20),
              overflowY: 'auto',
            },
          }}
        >
          <Stack gapPx={12}>{children}</Stack>
        </Box>
      )}
    </AlertDialog>
  );
}
