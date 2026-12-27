/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { DOCK_STRENGTH, dockGlass, useDockGlass } from './glass.js';
export { matchName, otherLayouts, plainText } from './match.js';
export {
  AppIcon,
  focusNode,
  type IconGlassShape,
  type IconPicture,
  type ShellIcon,
} from './parts.js';
export {
  ClockHands,
  turnOf,
  wallTime,
  type ClockHand,
  type ClockHandsProps,
} from './clock/hands.js';
export { Dock, type DockProps } from './dock/dock.js';
export { DOCK } from './dock/geometry.js';
export type { DockItem } from './dock/tile.js';
export * from './glyphs.js';
export * from './panel/types.js';
export {
  Disc,
  Panel,
  PANEL,
  PanelGroup,
  PanelHeader,
  PanelLine,
  PanelNote,
  PanelRow,
  type PanelRowProps,
  PanelSection,
  PanelSlider,
} from './panel/rows.js';
export {
  BluetoothPanel,
  type BluetoothPanelProps,
  InputBadge,
  SoundPanel,
  type SoundPanelProps,
  WifiPanel,
  type WifiPanelProps,
} from './panel/devices.js';
export {
  BatteryPanel,
  type BatteryPanelProps,
  ControlPanel,
  type ControlPanelProps,
  FocusPanel,
  type FocusPanelProps,
  InputPanel,
  type InputPanelProps,
} from './panel/system.js';
export {
  BAR,
  type BarMenu,
  type BarStatus,
  clockLabel,
  MenuBar,
  type MenuBarProps,
  useClock,
} from './bar/menubar.js';
export { Launchpad, type LaunchpadProps } from './launchpad/launchpad.js';
export type { LaunchpadApp } from './launchpad/tiles.js';
export { launchpadGrid, type LaunchpadGrid } from './launchpad/grid.js';
export * from './launchpad/layout.js';
export { createPinch, type PinchEvent } from './launchpad/pinch.js';
export { Switcher, type SwitcherItem, type SwitcherProps, switchTo } from './overlay/switcher.js';
export { switcherSizes } from './overlay/sizes.js';
export { LevelDisplay, type LevelDisplayProps } from './overlay/level.js';
export * from './overlay/notifications.js';
export {
  FRAME,
  type FrameDrag,
  type FrameResize,
  type GesturePhase,
  WindowFrame,
  type WindowFrameProps,
} from './frame/frame.js';
export { type Layout, LayoutMenu, type LayoutMenuProps } from './frame/layouts.js';
