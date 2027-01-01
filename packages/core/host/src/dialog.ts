/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type * as React from 'react';
import type { UiStyleSpec } from '@kgx/ir';

/** The window of a dialog, for hosts that open and close it themselves. */
export interface HostDialogFrameProps {
  title: string;
  onClose: () => void;
  closing?: boolean;
  motion?: 'default' | 'zoom' | 'sheet';
  backdrop: UiStyleSpec;
  panel: UiStyleSpec;
  children: React.ReactNode;
}

/** Capabilities exposed to a floating dialog rendered by a system dialog host. */
export interface SystemDialogHandle {
  /** True when the dialog owns an independent OS/compositor window (no desktop overlay wrapper). */
  readonly independent: boolean;
  /** True when the OS compositor window already renders the vibrancy backdrop, clip, and shadow. */
  readonly compositorBackdrop?: boolean;
  /** Starts a compositor-managed window move when running in an independent native window. */
  readonly startMove?: () => void;
  /** Raises this dialog above sibling floating system dialogs on an in-process desktop layer. */
  readonly raise?: () => void;
}

/** Registration spec for a floating dialog presented outside any calling window's bounds. */
export interface SystemDialogSpec {
  readonly id: string;
  readonly kind: 'alert' | 'modal';
  readonly title?: string;
  readonly dismissible: boolean;
  readonly maxWidth?: number;
  readonly preferredHeight?: number;
  readonly onClose: () => void;
  readonly render: (handle: SystemDialogHandle) => React.ReactNode;
}

/**
 * Shell or OS host that presents floating dialogs independently of the calling app window:
 * - In-process Desktop (Studio, Web/WASM): renders on a top-level desktop floating layer.
 * - Out-of-process Linux `.app`: spawns an independent frameless floating Wayland window.
 */
export interface SystemDialogHost {
  readonly upsert: (spec: SystemDialogSpec) => void;
  readonly remove: (id: string) => void;
}
