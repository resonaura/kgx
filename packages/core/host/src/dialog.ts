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
