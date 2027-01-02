/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type CapturedDesktopGesture =
  | { readonly type: 'begin' }
  | { readonly type: 'swipe'; readonly x: number; readonly y: number }
  | { readonly type: 'pinch'; readonly scale: number }
  | { readonly type: 'end' }
  | { readonly type: 'cancel' };

// CGEventFlags modifier masks
export const MAC_FLAG_SHIFT = 1 << 17;
export const MAC_FLAG_CTRL = 1 << 18;
export const MAC_FLAG_ALT = 1 << 19;
export const MAC_FLAG_CMD = 1 << 20;

// IOHIDEvent / CGS gesture constants
export const HID_NAV_SWIPE = 16;
export const HID_DOCK_SWIPE = 23;
export const HID_FLUID_TOUCH_GESTURE = 27;

const MOTION_HORIZONTAL = 1;
const MOTION_VERTICAL = 2;
const MOTION_PINCH = 3;
const PHASE_BEGAN = 1;
const PHASE_CHANGED = 2;
const PHASE_ENDED = 4;
const PHASE_CANCELLED = 8;

/** macOS hardware virtual keycodes (`HIToolbox/Events.h`) mapped to YuzuOS key names. */
const MAC_KEYCODE_NAMES: Readonly<Record<number, string>> = {
  0: 'a',
  1: 's',
  2: 'd',
  3: 'f',
  4: 'h',
  5: 'g',
  6: 'z',
  7: 'x',
  8: 'c',
  9: 'v',
  11: 'b',
  12: 'q',
  13: 'w',
  14: 'e',
  15: 'r',
  16: 'y',
  17: 't',
  18: '1',
  19: '2',
  20: '3',
  21: '4',
  22: '6',
  23: '5',
  24: '=',
  25: '9',
  26: '7',
  27: '-',
  28: '8',
  29: '0',
  30: ']',
  31: 'o',
  32: 'u',
  33: '[',
  34: 'i',
  35: 'p',
  36: 'enter',
  37: 'l',
  38: 'j',
  39: "'",
  40: 'k',
  41: ';',
  42: '\\',
  43: ',',
  44: '/',
  45: 'n',
  46: 'm',
  47: '.',
  48: 'tab',
  49: 'space',
  50: '`',
  51: 'backspace',
  53: 'escape',
  96: 'f5',
  97: 'f6',
  98: 'f7',
  99: 'f3',
  100: 'f8',
  101: 'f9',
  103: 'f11',
  109: 'f10',
  111: 'f12',
  117: 'delete',
  118: 'f4',
  120: 'f2',
  122: 'f1',
  123: 'left',
  124: 'right',
  125: 'down',
  126: 'up',
  131: 'f4',
  160: 'f3',
};

/** System shortcuts that macOS WindowServer/Dock/Spotlight steals if not swallowed by our tap. */
const MAC_SYSTEM_RESERVED_CHORDS = new Set([
  'super-tab',
  'shift-super-tab',
  'super-space',
  'ctrl-space',
  'ctrl-shift-space',
  'ctrl-super-space',
  'ctrl-up',
  'ctrl-down',
  'ctrl-left',
  'ctrl-right',
  'super-h',
  'alt-super-h',
  'super-q',
  'ctrl-super-q',
  'super-m',
  'super-w',
  'super-`',
  'shift-super-`',
  'alt-super-escape',
  'shift-super-3',
  'shift-super-4',
  'shift-super-5',
  'f3',
  'f4',
  'f11',
  'ctrl-super-f',
]);

export function macosKeyCodeToName(keyCode: number): string | null {
  return MAC_KEYCODE_NAMES[keyCode] ?? null;
}

/** Formats a macOS `CGEvent` keycode + flags into a canonical YuzuOS `readKeys` chord string. */
export function formatMacChord(keyCode: number, flags: number): string | null {
  const key = macosKeyCodeToName(keyCode);
  if (!key) return null;
  const parts: string[] = [];
  if ((flags & MAC_FLAG_CTRL) !== 0) parts.push('ctrl');
  if ((flags & MAC_FLAG_ALT) !== 0) parts.push('alt');
  if ((flags & MAC_FLAG_SHIFT) !== 0) parts.push('shift');
  if ((flags & MAC_FLAG_CMD) !== 0) parts.push('super');
  parts.push(key);
  return parts.join('-');
}

/** `Ctrl+Option+G` or `Ctrl+Option+Escape` always releases VM capture immediately. */
export function isVmReleaseChord(keyCode: number, flags: number): boolean {
  const hasCtrl = (flags & MAC_FLAG_CTRL) !== 0;
  const hasAlt = (flags & MAC_FLAG_ALT) !== 0;
  const hasCmd = (flags & MAC_FLAG_CMD) !== 0;
  if (!hasCtrl || !hasAlt || hasCmd) return false;
  return keyCode === 5 || keyCode === 53;
}

export function isMacSystemReservedChord(chord: string): boolean {
  return MAC_SYSTEM_RESERVED_CHORDS.has(chord);
}

export interface MacGestureDecodeState {
  active: boolean;
  motion: number;
  pinchScale: number;
}

export function createMacGestureDecodeState(): MacGestureDecodeState {
  return { active: false, motion: 0, pinchScale: 1 };
}

/**
 * Translates macOS `kIOHIDEventTypeDockSwipe` / `FluidTouchGesture` (3/4/5-finger Launchpad
 * pinch, Mission Control, App Exposé, and Spaces swipe) into YuzuOS `DesktopGesture` events.
 */
export function decodeMacDockSwipe(
  hidType: number,
  motion: number,
  progress: number,
  zoomValue: number,
  phase: number,
  state: MacGestureDecodeState,
): readonly CapturedDesktopGesture[] {
  if (
    hidType !== HID_DOCK_SWIPE &&
    hidType !== HID_NAV_SWIPE &&
    hidType !== HID_FLUID_TOUCH_GESTURE
  ) {
    return [];
  }
  const out: CapturedDesktopGesture[] = [];

  if ((phase & PHASE_BEGAN) !== 0 && (phase & PHASE_CHANGED) === 0) {
    state.active = true;
    state.motion = motion || state.motion;
    state.pinchScale = 1;
    out.push({ type: 'begin' });
    return out;
  }

  if ((phase & PHASE_CANCELLED) !== 0) {
    if (!state.active) return [];
    state.active = false;
    state.motion = 0;
    state.pinchScale = 1;
    out.push({ type: 'cancel' });
    return out;
  }

  if ((phase & PHASE_ENDED) !== 0) {
    if (!state.active) return [];
    state.active = false;
    state.motion = 0;
    state.pinchScale = 1;
    out.push({ type: 'end' });
    return out;
  }

  if ((phase & PHASE_CHANGED) !== 0) {
    if (!state.active) {
      state.active = true;
      state.motion = motion;
      state.pinchScale = 1;
      out.push({ type: 'begin' });
    }
    const effectiveMotion = motion || state.motion;
    if (effectiveMotion) state.motion = effectiveMotion;
    const raw = progress !== 0 ? progress : zoomValue;
    if (raw === 0) return out;

    if (effectiveMotion === MOTION_PINCH) {
      // Observed on macOS DockSwipe (type=30, hid=23, motion=3): `progress` is cumulative and
      // positive on pinch-IN (0 -> ~0.68 to open Apps/Launchpad), negative on spread-OUT.
      // Travel expects `scale < 1` for pinch-IN (`delta = (1 - scale) / 0.44`).
      state.pinchScale = Math.max(0.2, Math.min(2.5, 1 - raw));
      out.push({ type: 'pinch', scale: state.pinchScale });
    } else if (effectiveMotion === MOTION_HORIZONTAL) {
      out.push({ type: 'swipe', x: raw * 320, y: 0 });
    } else if (effectiveMotion === MOTION_VERTICAL) {
      out.push({ type: 'swipe', x: 0, y: -raw * 320 });
    }
  }

  return out;
}
