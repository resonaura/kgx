/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { AlertStatus } from '../../feedback/alert.js';
import type { BackdropVariant } from '../drawer.js';

export interface DialogCompoundCtx {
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

export const DialogCompoundContext = React.createContext<DialogCompoundCtx | null>(null);

export const MODAL_WIDTH: Readonly<Record<DialogCompoundCtx['size'], number | undefined>> = {
  xs: 320,
  sm: 400,
  md: 480,
  lg: 640,
  cover: undefined,
  full: undefined,
};
