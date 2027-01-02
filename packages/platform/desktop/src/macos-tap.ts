/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { appKitBridge, findAppKitWindow, type Pointer, type Rect } from '@kgx/platform-materials';
import {
  createMacGestureDecodeState,
  decodeMacDockSwipe,
  formatMacChord,
  HID_DOCK_SWIPE,
  HID_FLUID_TOUCH_GESTURE,
  HID_NAV_SWIPE,
  isMacSystemReservedChord,
  isVmReleaseChord,
  MAC_FLAG_ALT,
  MAC_FLAG_CMD,
  MAC_FLAG_CTRL,
  type CapturedDesktopGesture,
} from './macos-tap-codec.js';
import { createMacTrustHelper, type MacTrustSnapshot } from './macos-trust.js';

export type { MacTrustSnapshot } from './macos-trust.js';

export {
  createMacGestureDecodeState,
  decodeMacDockSwipe,
  formatMacChord,
  isMacSystemReservedChord,
  isVmReleaseChord,
  macosKeyCodeToName,
  type CapturedDesktopGesture,
  type MacGestureDecodeState,
} from './macos-tap-codec.js';

export interface MacTapCallbacks {
  readonly windowTitle?: string;
  readonly insetPx: number;
  readonly getIsActive?: () => boolean;
  readonly getIsFullscreen?: () => boolean;
  readonly onReleaseChord: () => void;
  readonly onCapturedKeyChord?: (chord: string) => boolean;
  readonly onCapturedKeyRelease?: () => void;
  readonly onCapturedGesture?: (gesture: CapturedDesktopGesture) => void;
}

export interface MacTapDriver extends MacTrustSnapshot {
  readonly refreshTrust: () => MacTrustSnapshot;
  readonly requestPermission: () => boolean;
  readonly start: () => boolean;
  readonly tick: () => boolean;
  readonly stop: () => void;
  readonly dispose: () => void;
}

interface ScreenRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const CG_LEFT_MOUSE_DOWN = 1;
const CG_RIGHT_MOUSE_DRAGGED = 7;
const CG_KEY_DOWN = 10;
const CG_FLAGS_CHANGED = 12;
const CG_SCROLL_WHEEL = 22;
const CG_OTHER_MOUSE_DOWN = 25;
const CG_OTHER_MOUSE_DRAGGED = 27;
const CG_GESTURE = 29;
const CG_DOCK_CONTROL = 30;
const CG_TAP_DISABLED_TIMEOUT = 0xfffffffe;
const CG_TAP_DISABLED_USER = 0xffffffff;

const FIELD_KEYCODE = 9;
const FIELD_CGS_EVENT_TYPE = 55;
const FIELD_GESTURE_HID_TYPE = 110;
const FIELD_GESTURE_ZOOM_VALUE = 113;
const FIELD_GESTURE_SWIPE_MOTION = 123;
const FIELD_GESTURE_SWIPE_PROGRESS = 124;
const FIELD_GESTURE_PHASE = 132;

function clampToRect(
  pt: { readonly x: number; readonly y: number },
  rect: ScreenRect,
  inset: number,
): { readonly x: number; readonly y: number; readonly clamped: boolean } {
  const minX = Math.min(rect.left + inset, rect.right);
  const maxX = Math.max(minX, rect.right - inset);
  const minY = Math.min(rect.top + inset, rect.bottom);
  const maxY = Math.max(minY, rect.bottom - inset);
  const x = Math.min(maxX, Math.max(minX, pt.x));
  const y = Math.min(maxY, Math.max(minY, pt.y));
  return { x, y, clamped: x !== pt.x || y !== pt.y };
}

function isMouseEventType(type: number): boolean {
  return (
    (type >= CG_LEFT_MOUSE_DOWN && type <= CG_RIGHT_MOUSE_DRAGGED) ||
    type === CG_SCROLL_WHEEL ||
    (type >= CG_OTHER_MOUSE_DOWN && type <= CG_OTHER_MOUSE_DRAGGED)
  );
}

/**
 * Creates a macOS VM-grade input capture driver backed by an active CoreGraphics `CGEventTap`
 * (`kCGHIDEventTap` with `kCGSessionEventTap` fallback) + `NSApplicationPresentationOptions`.
 *
 * Captures:
 * - Mouse pointer (synchronous clamping inside WindowServer — zero edge/hot-corner leaks)
 * - Trackpad 3/4/5-finger system gestures (swallows macOS Launchpad/Mission Control/Spaces and
 *   forwards them directly into YuzuOS `Travel`)
 * - Keyboard system shortcuts (`Cmd+Tab`, `Cmd+Space`, `Ctrl+Arrows`, `Cmd+H/Q/M/W`, `F3/F4/F11`)
 *   while preserving `Ctrl+Option+G` / `Ctrl+Option+Esc` as an unbreakable VM release chord.
 */
export function createMacEventTapDriver(
  koffi: typeof import('koffi'),
  options: MacTapCallbacks,
): MacTapDriver {
  const bridge = appKitBridge(koffi);
  const cg = koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics');
  const cf = koffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation');
  const objc = koffi.load('/usr/lib/libobjc.A.dylib');
  const trustHelper = createMacTrustHelper(koffi);

  const cgPoint = koffi.struct({ x: 'double', y: 'double' });
  const nsRect = koffi.struct({
    origin: koffi.struct({ x: 'double', y: 'double' }),
    size: koffi.struct({ width: 'double', height: 'double' }),
  });

  const sel = objc.func('void *sel_registerName(const char *)');
  const readRect =
    process.arch === 'x64'
      ? objc.func('objc_msgSend_stret', 'void', [
          koffi.out(koffi.pointer(nsRect)),
          'void *',
          'void *',
        ])
      : objc.func('objc_msgSend', nsRect, ['void *', 'void *']);
  const setUlong = objc.func('objc_msgSend', 'void', ['void *', 'void *', 'ulong']);

  const createEvent = cg.func('void *CGEventCreate(void *)');
  const getLocation = cg.func('CGEventGetLocation', cgPoint, ['void *']);
  const setLocation = cg.func('CGEventSetLocation', 'void', ['void *', cgPoint]);
  const getFlags = cg.func('uint64 CGEventGetFlags(void *)');
  const getIntField = cg.func('int64 CGEventGetIntegerValueField(void *, uint32)');
  const getDoubleField = cg.func('double CGEventGetDoubleValueField(void *, uint32)');
  const warpCursorPt = cg.func('CGWarpMouseCursorPosition', 'int', [cgPoint]);
  const tapCreate = cg.func(
    'void *CGEventTapCreate(uint32 tap, uint32 place, uint32 options, uint64 eventsOfInterest, void *callback, void *userInfo)',
  );
  const tapEnable = cg.func('void CGEventTapEnable(void *, bool)');

  const createSource = cf.func('void *CFMachPortCreateRunLoopSource(void *, void *, intptr)');
  const getMainLoop = cf.func('void *CFRunLoopGetMain(void)');
  const addSource = cf.func('void CFRunLoopAddSource(void *, void *, void *)');
  const removeSource = cf.func('void CFRunLoopRemoveSource(void *, void *, void *)');
  const invalidatePort = cf.func('void CFMachPortInvalidate(void *)');
  const cfRelease = cf.func('void CFRelease(void *)');
  const commonModes = koffi.decode(cf.symbol('kCFRunLoopCommonModes'), 'void *');

  const frameSel = sel('frame');
  const setPresSel = sel('setPresentationOptions:');
  const app = bridge.id(bridge.klass('NSApplication'), 'sharedApplication');

  let trust = trustHelper.readSnapshot();
  const gestureState = createMacGestureDecodeState();
  let cachedRect: ScreenRect | null = null;
  let tapPort: Pointer = null;
  let runLoopSource: Pointer = null;
  let registeredCb: unknown = null;
  let active = false;
  let presentationApplied = false;
  let switcherOwnerFlag = 0;

  const rectOf = (obj: Pointer): Rect => {
    if (process.arch !== 'x64') return readRect(obj, frameSel) as Rect;
    const out = {};
    readRect(out, obj, frameSel);
    return out as Rect;
  };

  const resolveWindow = (): Pointer => {
    const key = bridge.id(app, 'keyWindow');
    if (key) return key;
    if (options.windowTitle) {
      const found = findAppKitWindow(bridge, options.windowTitle);
      if (found) return found;
    }
    return bridge.id(app, 'mainWindow');
  };

  const refreshWindowRect = (): boolean =>
    bridge.withAutoreleasePool(() => {
      if (options.getIsActive && !options.getIsActive()) return false;
      const win = resolveWindow();
      if (!win || !bridge.readFlag(win, 'isKeyWindow')) return false;
      const screens = bridge.id(bridge.klass('NSScreen'), 'screens');
      let primaryH = 0;
      for (const screen of bridge.objects(screens)) {
        primaryH = rectOf(screen).size.height;
        break;
      }
      if (primaryH <= 0) return false;
      const r = rectOf(win);
      cachedRect = {
        left: r.origin.x,
        right: r.origin.x + r.size.width,
        top: primaryH - (r.origin.y + r.size.height),
        bottom: primaryH - r.origin.y,
      };
      return true;
    });

  const applyPresentation = (): void => {
    const fullscreen = options.getIsFullscreen?.() === true;
    const flags = fullscreen
      ? (1 << 1) | (1 << 3) | (1 << 5) | (1 << 6) | (1 << 8)
      : (1 << 0) | (1 << 5) | (1 << 8);
    try {
      setUlong(app, setPresSel, flags);
      presentationApplied = true;
    } catch {
      if (fullscreen) {
        try {
          setUlong(app, setPresSel, (1 << 1) | (1 << 3));
          presentationApplied = true;
        } catch {
          // Ignore.
        }
      }
    }
  };

  const clearPresentation = (): void => {
    if (!presentationApplied) return;
    presentationApplied = false;
    try {
      setUlong(app, setPresSel, 0);
    } catch {
      // Best-effort restore.
    }
  };

  const safe = (fn: () => void): void => {
    try {
      fn();
    } catch {
      // Best-effort cleanup.
    }
  };

  const uninstallTap = (): void => {
    active = false;
    switcherOwnerFlag = 0;
    if (gestureState.active) {
      gestureState.active = false;
      gestureState.motion = 0;
      gestureState.pinchScale = 1;
      queueMicrotask(() => options.onCapturedGesture?.({ type: 'cancel' }));
    }
    if (tapPort) safe(() => tapEnable(tapPort, false));
    if (runLoopSource) {
      const src = runLoopSource;
      runLoopSource = null;
      safe(() => {
        removeSource(getMainLoop(), src, commonModes);
        cfRelease(src);
      });
    }
    if (tapPort) {
      const port = tapPort;
      tapPort = null;
      safe(() => {
        invalidatePort(port);
        cfRelease(port);
      });
    }
    if (registeredCb) {
      const cb = registeredCb;
      registeredCb = null;
      safe(() => koffi.unregister(cb as Parameters<typeof koffi.unregister>[0]));
    }
  };

  const installTap = (): boolean => {
    if (!trustHelper.isTrustedNow()) return false;
    if (tapPort) {
      tapEnable(tapPort, true);
      active = true;
      return true;
    }
    const proto = koffi.proto(
      'void *KgxVmTapCallback(void *proxy, uint32 type, void *event, void *userInfo)',
    );
    const callback = koffi.register((_proxy: Pointer, type: number, event: Pointer): Pointer => {
      if (!active) return event;
      try {
        if (type === CG_TAP_DISABLED_TIMEOUT || type === CG_TAP_DISABLED_USER) {
          if (tapPort) tapEnable(tapPort, true);
          return event;
        }

        if (isMouseEventType(type) && cachedRect) {
          const pt = getLocation(event) as { x: number; y: number };
          const clamped = clampToRect(pt, cachedRect, options.insetPx);
          if (clamped.clamped) {
            setLocation(event, { x: clamped.x, y: clamped.y });
            warpCursorPt({ x: clamped.x, y: clamped.y });
          }
          return event;
        }

        if (type === CG_GESTURE || type === CG_DOCK_CONTROL) {
          const hidType = Number(getIntField(event, FIELD_GESTURE_HID_TYPE));
          const cgsType = Number(getIntField(event, FIELD_CGS_EVENT_TYPE));
          const motion = Number(getIntField(event, FIELD_GESTURE_SWIPE_MOTION));
          const progress = Number(getDoubleField(event, FIELD_GESTURE_SWIPE_PROGRESS));
          const zoomValue = Number(getDoubleField(event, FIELD_GESTURE_ZOOM_VALUE));
          const phase = Number(getIntField(event, FIELD_GESTURE_PHASE));
          if (process.env.YUZU_DEBUG_GESTURES === '1') {
            console.error(
              `[mac-gesture] type=${type} hid=${hidType} cgs=${cgsType} motion=${motion} prog=${progress.toFixed(4)} zoom=${zoomValue.toFixed(4)} phase=${phase}`,
            );
          }
          if (
            hidType === HID_DOCK_SWIPE ||
            hidType === HID_NAV_SWIPE ||
            hidType === HID_FLUID_TOUCH_GESTURE ||
            cgsType === CG_DOCK_CONTROL
          ) {
            const gestures = decodeMacDockSwipe(
              hidType === 0 && cgsType === CG_DOCK_CONTROL ? HID_DOCK_SWIPE : hidType,
              motion,
              progress,
              zoomValue,
              phase,
              gestureState,
            );
            if (gestures.length > 0 && options.onCapturedGesture) {
              const onGesture = options.onCapturedGesture;
              queueMicrotask(() => {
                for (const g of gestures) onGesture(g);
              });
            }
            return null;
          }
          return event;
        }

        if (type === CG_KEY_DOWN) {
          const keyCode = Number(getIntField(event, FIELD_KEYCODE));
          const flags = Number(BigInt(getFlags(event)) & 0xffffffffn);
          if (isVmReleaseChord(keyCode, flags)) {
            queueMicrotask(() => options.onReleaseChord());
            return null;
          }
          const chord = formatMacChord(keyCode, flags);
          if (chord) {
            const reserved = isMacSystemReservedChord(chord);
            const handled = options.onCapturedKeyChord?.(chord) ?? false;
            if (handled || reserved) {
              if (keyCode === 48) {
                switcherOwnerFlag =
                  (flags & MAC_FLAG_CMD) !== 0
                    ? MAC_FLAG_CMD
                    : (flags & MAC_FLAG_ALT) !== 0
                      ? MAC_FLAG_ALT
                      : (flags & MAC_FLAG_CTRL) !== 0
                        ? MAC_FLAG_CTRL
                        : switcherOwnerFlag;
              } else if (keyCode === 53 || keyCode === 36) {
                switcherOwnerFlag = 0;
              }
              return null;
            }
          }
          return event;
        }

        if (type === CG_FLAGS_CHANGED && switcherOwnerFlag !== 0) {
          const flags = Number(BigInt(getFlags(event)) & 0xffffffffn);
          if ((flags & switcherOwnerFlag) === 0) {
            switcherOwnerFlag = 0;
            queueMicrotask(() => options.onCapturedKeyRelease?.());
          }
          return event;
        }
      } catch {
        // Never crash or trap events inside the CoreGraphics tap callback.
      }
      return event;
    }, koffi.pointer(proto));

    const port: Pointer =
      tapCreate(0, 0, 0, 0xffffffffffffffffn, callback, null) ??
      tapCreate(1, 0, 0, 0xffffffffffffffffn, callback, null);
    if (!port) {
      koffi.unregister(callback);
      return false;
    }
    const source: Pointer = createSource(null, port, 0);
    if (!source) {
      invalidatePort(port);
      cfRelease(port);
      koffi.unregister(callback);
      return false;
    }
    addSource(getMainLoop(), source, commonModes);
    tapEnable(port, true);
    tapPort = port;
    runLoopSource = source;
    registeredCb = callback;
    active = true;
    return true;
  };

  const clampFallbackOnce = (): boolean => {
    if (!refreshWindowRect() || !cachedRect) return false;
    const ev: Pointer = createEvent(null);
    if (!ev) return true;
    try {
      const pt = getLocation(ev) as { x: number; y: number };
      const clamped = clampToRect(pt, cachedRect, options.insetPx);
      if (clamped.clamped) warpCursorPt({ x: clamped.x, y: clamped.y });
    } finally {
      cfRelease(ev);
    }
    return true;
  };

  const requestPermission = (): boolean => {
    const ok = trustHelper.promptPermissions();
    trust = trustHelper.readSnapshot();
    return ok || !trust.permissionRequired;
  };

  return {
    get backend() {
      return trust.backend;
    },
    get capturesKeyboard() {
      return trust.capturesKeyboard;
    },
    get capturesGestures() {
      return trust.capturesGestures;
    },
    get permissionRequired() {
      return trust.permissionRequired;
    },
    refreshTrust() {
      trust = trustHelper.readSnapshot();
      return trust;
    },
    requestPermission,
    start() {
      if (!refreshWindowRect()) return false;
      trust = trustHelper.readSnapshot();
      const tapped = !trust.permissionRequired ? installTap() : false;
      applyPresentation();
      if (!tapped) return clampFallbackOnce();
      return true;
    },
    tick() {
      if (tapPort) return refreshWindowRect();
      if (trustHelper.isTrustedNow()) {
        trust = trustHelper.readSnapshot();
        if (installTap()) return refreshWindowRect();
      }
      return clampFallbackOnce();
    },
    stop() {
      uninstallTap();
      clearPresentation();
    },
    dispose() {
      uninstallTap();
      clearPresentation();
    },
  };
}
