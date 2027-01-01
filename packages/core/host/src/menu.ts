/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Action item serialized for presentation by a shell-owned system context menu host. */
export interface SystemMenuActionItem {
  readonly type?: 'item';
  readonly id: string;
  readonly label: string;
  readonly iconName?: string;
  readonly checked?: boolean;
  readonly shortcut?: string;
  readonly destructive?: boolean;
  readonly disabled?: boolean;
  readonly submenu?: readonly SystemMenuEntry[];
}

export interface SystemMenuSeparatorItem {
  readonly type: 'separator';
}

export interface SystemMenuLabelItem {
  readonly type: 'label';
  readonly label: string;
}

export type SystemMenuEntry =
  | SystemMenuActionItem
  | SystemMenuSeparatorItem
  | SystemMenuLabelItem;

export interface SystemMenuRequest {
  readonly id: string;
  readonly ariaLabel: string;
  /** Pointer coordinates in the caller's coordinate space (window-local for out-of-process apps). */
  readonly point: { readonly x: number; readonly y: number };
  readonly items: readonly SystemMenuEntry[];
  readonly onSelect: (entryId: string) => void;
  readonly onClose: () => void;
}

/**
 * Shell or OS host that presents context menus above every window so menus are never clipped by
 * the calling window's surface bounds.
 */
export interface SystemMenuHost {
  readonly open: (request: SystemMenuRequest) => void;
  readonly close: (id: string) => void;
}
