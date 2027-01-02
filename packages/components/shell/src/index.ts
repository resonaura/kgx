/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { DOCK_STRENGTH, dockGlass, useDockGlass } from './glass.js';
export { usePointerHandlers, type PointerSteps } from './pointer.js';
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
  useClockEpoch,
  wallTime,
  type ClockHand,
  type ClockHandsProps,
} from './clock/hands.js';
export { Dock, type DockProps } from './dock/dock.js';
export { boxAt, DOCK, rowWidth, type DockSide, type DockSlot } from './dock/geometry.js';
export type { DockItem } from './dock/tile.js';
export * from './glyphs.js';
export { DeviceIcon } from './devices.js';
export {
  ControlCenterIcon,
  EthernetIcon,
  LockIcon,
  signalBars,
  VolumeIcon,
  WifiIcon,
} from './symbols.js';
export * from './panel/types.js';
export {
  Disc,
  Panel,
  PANEL,
  PanelGroup,
  PanelHeader,
  PanelLine,
  PanelMeta,
  PanelNote,
  PanelRow,
  type PanelRowProps,
  PanelSection,
  PanelSlider,
} from './panel/rows.js';
export {
  BluetoothPanel,
  chargeText,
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
  type MenuBarOpenOptions,
  type MenuBarProps,
  useClock,
} from './bar/menubar.js';
export { Launchpad, type LaunchpadProps } from './launchpad/launchpad.js';
export type { LaunchpadSwipeHandler } from './launchpad/paging.js';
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
export {
  privacyToneColor,
  privacyToneForeground,
  type ShellPrivacyTone,
} from './privacy/colors.js';
export { LivePreview, type AttachPreview, type LivePreviewProps } from './privacy/preview.js';
export { PrivacyDot, type PrivacyDotProps } from './privacy/dot.js';
export { PrivacyMenuPill, type PrivacyMenuPillProps } from './privacy/pills.js';
export {
  ControlCenterPrivacyBanner,
  type ControlCenterPrivacyBannerProps,
  type PrivacyBannerEntry,
} from './privacy/banner.js';
export {
  MicLevelMeter,
  MicModePopover,
  MicModeSection,
  type MicModePopoverProps,
  type MicModeSectionProps,
  type ShellAudioInputDevice,
  type ShellMicMode,
} from './privacy/mic-panel.js';
export {
  CameraEffectsPopover,
  type CameraEffectsPopoverProps,
  type ShellBackgroundOption,
  type ShellCameraEffects,
  type ShellReactionKind,
} from './privacy/camera-panel.js';
export {
  ScreenSharePopover,
  type ScreenSharePopoverProps,
  type ShellPresenterMode,
  type ShellScreenSession,
} from './privacy/screen-panel.js';
export { volumeSvg, type VolumeDesign } from './volume.js';
export * from './media/index.js';
