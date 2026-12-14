/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { useControllable } from '../kit/controllable.js';

export interface OverlayStateOptions {
  readonly isOpen?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (isOpen: boolean) => void;
}

export interface OverlayState {
  readonly isOpen: boolean;
  readonly setOpen: (isOpen: boolean) => void;
  readonly open: () => void;
  readonly close: () => void;
  readonly toggle: () => void;
}

/** Shared controlled/uncontrolled state hook for modals, drawers, sheets, popovers, and tooltips. */
export function useOverlayState({
  isOpen: controlledOpen,
  defaultOpen = false,
  onOpenChange,
}: OverlayStateOptions = {}): OverlayState {
  const [isOpen, setOpen] = useControllable(controlledOpen, defaultOpen, onOpenChange);
  const open = React.useCallback(() => setOpen(true), [setOpen]);
  const close = React.useCallback(() => setOpen(false), [setOpen]);
  const toggle = React.useCallback(() => setOpen(!isOpen), [isOpen, setOpen]);
  return { isOpen, setOpen, open, close, toggle };
}
