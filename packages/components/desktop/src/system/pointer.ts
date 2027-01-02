/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CompositorInputConfig } from '@kgx/spaces';

export const POINTER_BUTTONS = ['left', 'right'] as const;
export type PointerButton = (typeof POINTER_BUTTONS)[number];

export const POINTER_ACCELERATIONS = ['adaptive', 'flat'] as const;
export type PointerAcceleration = (typeof POINTER_ACCELERATIONS)[number];

export const TRACKPAD_SECONDARY_CLICKS = ['two-fingers', 'bottom-right'] as const;
export type TrackpadSecondaryClick = (typeof TRACKPAD_SECONDARY_CLICKS)[number];

export const TRACKPAD_SCROLL_METHODS = ['two-fingers', 'edge'] as const;
export type TrackpadScrollMethod = (typeof TRACKPAD_SCROLL_METHODS)[number];

/** Live settings applied to mice, trackballs, and all other non-touchpad pointer devices. */
export interface MouseWishes {
  /** Standard (non-inverted) scrolling by default (`false`). */
  readonly naturalScroll: boolean;
  /** Pointer tracking speed in `[-1, 1]` (`0` = default). */
  readonly trackingSpeed: number;
  /** Scroll wheel multiplier in `[0.25, 3]` (`1` = default). */
  readonly scrollingSpeed: number;
  /** Adaptive pointer acceleration curve or flat (linear/raw) movement. */
  readonly acceleration: PointerAcceleration;
  /** Primary button side (`left` or `right` for left-handed layout). */
  readonly primaryButton: PointerButton;
  /** Pressing left and right buttons simultaneously emits a middle click. */
  readonly middleClickEmulation: boolean;
  /** Maximum interval between consecutive clicks counted as double-click (ms). */
  readonly doubleClickMs: number;
}

/** Live settings applied to built-in and external touchpads / trackpads. */
export interface TrackpadWishes {
  /** macOS-style natural scrolling by default (`true`). */
  readonly naturalScroll: boolean;
  /** Pointer tracking speed in `[-1, 1]` (`0` = default). */
  readonly trackingSpeed: number;
  /** Two-finger/edge scroll multiplier in `[0.25, 3]` (`1` = default). */
  readonly scrollingSpeed: number;
  /** Adaptive pointer acceleration curve or flat (linear) movement. */
  readonly acceleration: PointerAcceleration;
  /** Tap with one finger to click. */
  readonly tapToClick: boolean;
  /** Double-tap and hold to drag items. */
  readonly tapAndDrag: boolean;
  /** Briefly hold a tap-and-drag across finger lift. */
  readonly tapDragLock: boolean;
  /** Two-finger click (`clickfinger`) or bottom-right corner (`buttonareas`). */
  readonly secondaryClick: TrackpadSecondaryClick;
  /** Two-finger scroll or trackpad edge scroll where supported. */
  readonly scrollMethod: TrackpadScrollMethod;
  /** Ignore accidental palm touches while typing. */
  readonly disableWhileTyping: boolean;
  /** Swap primary and secondary trackpad buttons (left-handed). */
  readonly swapPrimaryButton: boolean;
}

export const MOUSE: MouseWishes = {
  naturalScroll: false,
  trackingSpeed: 0,
  scrollingSpeed: 1,
  acceleration: 'adaptive',
  primaryButton: 'left',
  middleClickEmulation: false,
  doubleClickMs: 500,
};

export const TRACKPAD: TrackpadWishes = {
  naturalScroll: true,
  trackingSpeed: 0,
  scrollingSpeed: 1,
  acceleration: 'adaptive',
  tapToClick: true,
  tapAndDrag: true,
  tapDragLock: false,
  secondaryClick: 'two-fingers',
  scrollMethod: 'two-fingers',
  disableWhileTyping: true,
  swapPrimaryButton: false,
};

type Fields = Readonly<Record<string, unknown>>;
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const flag = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;
const number = (value: unknown, fallback: number, low: number, high: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high
    ? value
    : fallback;

export function readMouseWishes(value: unknown, fallback: MouseWishes = MOUSE): MouseWishes {
  if (!isFields(value)) return fallback;
  return {
    naturalScroll: flag(value.naturalScroll, fallback.naturalScroll),
    trackingSpeed: number(value.trackingSpeed, fallback.trackingSpeed, -1, 1),
    scrollingSpeed: number(value.scrollingSpeed, fallback.scrollingSpeed, 0.25, 3),
    acceleration:
      POINTER_ACCELERATIONS.find((item) => item === value.acceleration) ?? fallback.acceleration,
    primaryButton:
      POINTER_BUTTONS.find((item) => item === value.primaryButton) ?? fallback.primaryButton,
    middleClickEmulation: flag(value.middleClickEmulation, fallback.middleClickEmulation),
    doubleClickMs: Math.round(number(value.doubleClickMs, fallback.doubleClickMs, 150, 1200)),
  };
}

export function readTrackpadWishes(
  value: unknown,
  fallback: TrackpadWishes = TRACKPAD,
): TrackpadWishes {
  if (!isFields(value)) return fallback;
  return {
    naturalScroll: flag(value.naturalScroll, fallback.naturalScroll),
    trackingSpeed: number(value.trackingSpeed, fallback.trackingSpeed, -1, 1),
    scrollingSpeed: number(value.scrollingSpeed, fallback.scrollingSpeed, 0.25, 3),
    acceleration:
      POINTER_ACCELERATIONS.find((item) => item === value.acceleration) ?? fallback.acceleration,
    tapToClick: flag(value.tapToClick, fallback.tapToClick),
    tapAndDrag: flag(value.tapAndDrag, fallback.tapAndDrag),
    tapDragLock: flag(value.tapDragLock, fallback.tapDragLock),
    secondaryClick:
      TRACKPAD_SECONDARY_CLICKS.find((item) => item === value.secondaryClick) ??
      fallback.secondaryClick,
    scrollMethod:
      TRACKPAD_SCROLL_METHODS.find((item) => item === value.scrollMethod) ?? fallback.scrollMethod,
    disableWhileTyping: flag(value.disableWhileTyping, fallback.disableWhileTyping),
    swapPrimaryButton: flag(value.swapPrimaryButton, fallback.swapPrimaryButton),
  };
}

/** Translates persisted mouse + trackpad preferences into a live compositor input command. */
export function pointerInputConfig(
  mouse: MouseWishes,
  trackpad: TrackpadWishes,
): CompositorInputConfig {
  return {
    naturalScroll: trackpad.naturalScroll,
    tapToClick: trackpad.tapToClick,
    tapAndDrag: trackpad.tapAndDrag,
    tapDragLock: trackpad.tapDragLock,
    clickfinger: trackpad.secondaryClick === 'two-fingers',
    disableWhileTyping: trackpad.disableWhileTyping,
    edgeScroll: trackpad.scrollMethod === 'edge',
    scrollFactor: trackpad.scrollingSpeed,
    accelSpeed: trackpad.trackingSpeed,
    accelFlat: trackpad.acceleration === 'flat',
    leftHanded: trackpad.swapPrimaryButton,
    mouseNaturalScroll: mouse.naturalScroll,
    mouseScrollFactor: mouse.scrollingSpeed,
    mouseAccelSpeed: mouse.trackingSpeed,
    mouseAccelFlat: mouse.acceleration === 'flat',
    mouseLeftHanded: mouse.primaryButton === 'right',
    mouseMiddleEmulation: mouse.middleClickEmulation,
    doubleClickMs: mouse.doubleClickMs,
  };
}
