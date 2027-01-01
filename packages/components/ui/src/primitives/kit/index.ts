/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

export { KgxAlertDialog } from './alert.js';
export { Button, type ButtonProps, type ButtonRenderState } from './button.js';
export type { ButtonSemanticVariant, ButtonVariant } from './button/variants.js';
export {
  Checkbox as KitCheckbox,
  KgxCheckbox,
  KgxRadioGroup,
  RadioGroup as KitRadioGroup,
  type CheckboxProps,
  type RadioGroupItem,
  type RadioGroupProps,
} from './checkbox.js';
export { Combobox, KgxCombobox, type ComboboxItem, type ComboboxProps } from './combobox.js';
export {
  ContextMenu as KitContextMenu,
  KgxContextMenu,
  MenuLayer,
  type ContextMenuProps,
} from './context-menu.js';
export {
  GlassWithinContext,
  WindowRadiusContext,
  ModalControlSizeContext,
  useControlSize,
  useControllable,
} from './controllable.js';
export { Glass, GlassLayer, type GlassLayerProps, type GlassProps } from './glass.js';
export {
  KgxInput,
  KgxSearchField,
  Input,
  type InputProps,
  type SearchFieldProps,
} from './input.js';
export { LensController, LensOverlay, useLensController } from './lens-overlay.js';
export {
  useSlidingLensRail,
  type LensRailSlot,
  type SlidingLensRailOptions,
  type SlidingLensRailResult,
} from './lens-rail.js';
export {
  ActionMenu,
  KgxActionMenu,
  MenuCardRows,
  type ActionMenuProps,
  type MenuActionItem,
  type MenuEntry,
} from './menu.js';
export {
  hydrateSystemMenuEntries,
  serializeMenuEntries,
  SystemMenuHostProvider,
  useSystemMenuHost,
  type SerializedSystemMenu,
  type SystemMenuHostProviderProps,
} from './popup/system-menu.js';
export { PopoverShield } from './popup/shield.js';
export { useMenuSurfaceStyle } from './popup/submenu.js';
export { themedEntranceTransform, useThemedPresence } from './popup/motion.js';
export {
  createDialogVibrancyMaterial,
  DialogDragFrame,
  SystemDialogHostProvider,
  useDialogDrag,
  useSystemDialogHost,
  useSystemDialogPortal,
  type DialogDragFrameProps,
  type DialogDragOptions,
  type SystemDialogHostProviderProps,
} from './popup/dialog-surface.js';
export {
  ModalAction,
  ModalBody,
  ModalClose,
  ModalHeader,
  ModalTitle,
  ModalFooter,
  type ModalProps,
} from './modal.js';
export { useInteractivePress, type InteractivePressState } from './press.js';
export {
  SegmentedControl,
  SegmentsEngine,
  type SegmentChoiceItem,
  type SegmentedControlItem,
  type SegmentedControlProps,
} from './segments.js';
export { KgxTabBar, TabBar, type TabBarItem, type TabBarProps } from './tabbar.js';
export { KgxSheet, rubberBand, type SheetProps, type SheetSnapPoint } from './sheet.js';
export * from './sidebar/index.js';
export type { ControlSize } from '../../tokens/controls.js';
export { SliderTick } from './slider/scale.js';
export { type SliderProps } from './slider.js';
export {
  createSpring,
  prefersReducedMotion,
  scheduleAfterSpringTick,
  springing,
  within,
  type Spring,
} from './spring.js';
export {
  KgxStepper,
  Progress,
  Stepper as KitStepper,
  type ProgressProps,
  type SelectFieldItem,
  type SelectFieldProps,
  type StepperProps,
} from './stepper.js';
export { type SwitchProps } from './switch.js';
export {
  KgxToolbar,
  KgxToolbarTitle,
  Toolbar,
  ToolbarGroup,
  ToolbarTitle,
  type ToolbarEntry,
  type ToolbarItem,
  type ToolbarProps,
  type ToolbarTitleProps,
} from './toolbar.js';

export { type CardProps } from './card.js';
export {
  ButtonGroup,
  ButtonGroupSeparator,
  type ButtonGroupProps,
  type ButtonGroupVariant,
  type ButtonGroupSeparatorProps,
} from './button/group.js';
export { CloseButton, type CloseButtonProps, type CloseButtonVariant } from './button/close.js';
export {
  ToggleButton,
  ToggleButtonGroup,
  ToggleButtonGroupSeparator,
  type ToggleButtonProps,
  type ToggleButtonRenderState,
  type ToggleButtonGroupProps,
  type ToggleButtonGroupSeparatorProps,
} from './button/toggle.js';
export {
  detectKeyStyle,
  KeyStyleScope,
  Shortcut,
  shortcutWords,
  useKeyStyle,
  type KeyStyle,
  type ShortcutProps,
} from '../display/shortcut.js';
