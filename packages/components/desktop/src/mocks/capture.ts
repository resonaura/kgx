/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Browser-owned Keyboard Lock API key codes requested whenever YuzuOS enters fullscreen
 * (Chromium-based browsers). Allows OS/browser chords such as Alt+Tab, Meta, Ctrl+W/T/N/R,
 * and Escape to reach YuzuOS directly.
 */
export const CAPTURED_KEY_CODES: readonly string[] = [
  'Tab',
  'Escape',
  'MetaLeft',
  'MetaRight',
  'AltLeft',
  'AltRight',
  'ControlLeft',
  'ControlRight',
  'KeyW',
  'KeyT',
  'KeyN',
  'KeyR',
  'KeyL',
  'KeyP',
  'KeyS',
  'KeyF',
  'KeyG',
  'KeyD',
  'KeyH',
  'KeyJ',
  'KeyK',
  'KeyO',
  'KeyU',
  'KeyB',
  'KeyQ',
  'KeyM',
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
  'Digit5',
  'Digit6',
  'Digit7',
  'Digit8',
  'Digit9',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Space',
  'Backquote',
  'BracketLeft',
  'BracketRight',
  'Equal',
  'Minus',
  'Digit0',
  'F1',
  'F3',
  'F4',
  'F5',
  'F6',
  'F7',
  'F11',
];

const BROWSER_PRIMARY_KEYS = new Set([
  'tab',
  'w',
  't',
  'n',
  'r',
  'l',
  'p',
  's',
  'f',
  'g',
  'd',
  'h',
  'j',
  'k',
  'o',
  'u',
  'b',
  'q',
  'm',
  '+',
  '-',
  '=',
  '0',
  '[',
  ']',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
]);

const BROWSER_FUNCTION_KEYS = new Set(['f1', 'f3', 'f5', 'f6', 'f7', 'f11']);
const PAGE_SCROLL_KEYS = new Set([
  ' ',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
  'pageup',
  'pagedown',
  'home',
  'end',
  'backspace',
]);

interface NavigatorWithKeyboard extends Navigator {
  readonly keyboard?: {
    lock(keyCodes?: readonly string[]): Promise<void>;
    unlock(): void;
  };
}

export interface BrowserCaptureOptions {
  readonly root?: HTMLElement;
  /** Keep capture active (defaults to always on). */
  readonly enabled?: () => boolean;
  /** Prevent accidental tab close via `beforeunload` while fullscreen capture is active. */
  readonly guardUnloadInFullscreen?: boolean;
  /** Invoked when fullscreen/Keyboard Lock state changes. */
  readonly onFullscreenChange?: (active: boolean) => void;
}

export interface BrowserCaptureHandle {
  readonly requestFullscreen: () => Promise<boolean>;
  readonly exitFullscreen: () => Promise<void>;
  readonly isFullscreen: () => boolean;
  readonly supportsKeyboardLock: () => boolean;
  readonly dispose: () => void;
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/**
 * Returns true if the keyboard event triggers a browser-owned shortcut or navigation action that
 * should be prevented via `event.preventDefault()` so YuzuOS retains full capture.
 */
export function shouldBlockBrowserKey(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target'>,
): boolean {
  const key = event.key.toLowerCase();
  if (BROWSER_FUNCTION_KEYS.has(key)) return true;
  if (
    event.altKey &&
    (key === 'tab' ||
      key === 'arrowleft' ||
      key === 'arrowright' ||
      key === 'arrowup' ||
      key === 'arrowdown' ||
      key === 'home' ||
      key === 'f4' ||
      key === ' ')
  ) {
    return true;
  }
  if ((event.ctrlKey || event.metaKey) && BROWSER_PRIMARY_KEYS.has(key)) {
    return true;
  }
  if (!isEditable(event.target) && (key === 'tab' || PAGE_SCROLL_KEYS.has(key))) {
    return true;
  }
  return false;
}

function canScrollHorizontally(
  target: EventTarget | null,
  deltaX: number,
  stopAt: HTMLElement | null,
): boolean {
  let node: HTMLElement | null = target instanceof HTMLElement ? target : null;
  while (node && node !== stopAt) {
    const style = node.ownerDocument.defaultView?.getComputedStyle(node);
    const overflow = style?.overflowX ?? '';
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollWidth > node.clientWidth) {
      if (deltaX < 0 && node.scrollLeft > 0) return true;
      if (deltaX > 0 && node.scrollLeft + node.clientWidth < node.scrollWidth - 1) return true;
    }
    node = node.parentElement;
  }
  return false;
}

/**
 * Captures browser gestures, navigation swipes, context menus, zoom chords, and system/browser
 * keyboard shortcuts for a full-desktop browser session of YuzuOS.
 *
 * Calls `preventDefault()` (without blocking propagation to YuzuOS handlers) and automatically
 * engages Chromium's Keyboard Lock API whenever the document enters fullscreen.
 */
export function installBrowserCapture(options: BrowserCaptureOptions = {}): BrowserCaptureHandle {
  const win = typeof window !== 'undefined' ? window : undefined;
  const doc = typeof document !== 'undefined' ? document : undefined;
  const root = options.root ?? doc?.documentElement ?? undefined;
  const active = options.enabled ?? (() => true);
  const guardUnload = options.guardUnloadInFullscreen ?? true;
  const keyboard = (win?.navigator as NavigatorWithKeyboard | undefined)?.keyboard;

  const isFullscreen = (): boolean => Boolean(doc?.fullscreenElement);
  const supportsKeyboardLock = (): boolean => typeof keyboard?.lock === 'function';

  const syncKeyboardLock = (): void => {
    const full = isFullscreen();
    if (full && keyboard) {
      void keyboard.lock(CAPTURED_KEY_CODES).catch(() => undefined);
    } else if (!full && keyboard) {
      try {
        keyboard.unlock();
      } catch {
        // Ignore unlock errors outside supporting contexts.
      }
    }
    options.onFullscreenChange?.(full);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!active()) return;
    if (shouldBlockBrowserKey(event)) event.preventDefault();
  };

  const onWheel = (event: WheelEvent): void => {
    if (!active()) return;
    // Block trackpad pinch-zoom and Ctrl/Cmd+wheel zoom.
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      return;
    }
    // Block browser two-finger back/forward swipe when no inner element consumes horizontal scroll.
    if (
      Math.abs(event.deltaX) > Math.abs(event.deltaY) &&
      event.deltaX !== 0 &&
      !canScrollHorizontally(event.target, event.deltaX, root ?? null)
    ) {
      event.preventDefault();
    }
  };

  const onGesture = (event: Event): void => {
    if (active()) event.preventDefault();
  };

  const onContextMenu = (event: MouseEvent): void => {
    if (active()) event.preventDefault();
  };

  const onPointerDown = (event: PointerEvent | MouseEvent): void => {
    if (!active()) return;
    // Prevent middle-click autoscroll and mouse back/forward side buttons.
    if (event.button === 1 || event.button === 3 || event.button === 4) {
      event.preventDefault();
    }
  };

  const onAuxClick = (event: MouseEvent): void => {
    if (!active()) return;
    if (event.button === 1 || event.button === 3 || event.button === 4) {
      event.preventDefault();
    }
  };

  const onBeforeUnload = (event: BeforeUnloadEvent): void => {
    if (!guardUnload || !active() || !isFullscreen()) return;
    event.preventDefault();
    event.returnValue = '';
  };

  if (win && doc) {
    win.addEventListener('keydown', onKeyDown, true);
    win.addEventListener('wheel', onWheel, { passive: false, capture: true });
    win.addEventListener('gesturestart', onGesture, { passive: false, capture: true });
    win.addEventListener('gesturechange', onGesture, { passive: false, capture: true });
    win.addEventListener('gestureend', onGesture, { passive: false, capture: true });
    // After the page itself: it takes a click that is prevented already for one that was answered.
    win.addEventListener('contextmenu', onContextMenu);
    win.addEventListener('mousedown', onPointerDown, true);
    win.addEventListener('auxclick', onAuxClick, true);
    win.addEventListener('beforeunload', onBeforeUnload);
    doc.addEventListener('fullscreenchange', syncKeyboardLock);
    syncKeyboardLock();
  }

  return {
    requestFullscreen: async () => {
      if (!doc?.documentElement.requestFullscreen) return false;
      try {
        if (!doc.fullscreenElement) await doc.documentElement.requestFullscreen();
        syncKeyboardLock();
        return true;
      } catch {
        return false;
      }
    },
    exitFullscreen: async () => {
      if (!doc?.fullscreenElement || !doc.exitFullscreen) return;
      try {
        await doc.exitFullscreen();
      } catch {
        // Ignore fullscreen exit rejections.
      }
      syncKeyboardLock();
    },
    isFullscreen,
    supportsKeyboardLock,
    dispose: () => {
      if (!win || !doc) return;
      win.removeEventListener('keydown', onKeyDown, true);
      win.removeEventListener('wheel', onWheel, true);
      win.removeEventListener('gesturestart', onGesture, true);
      win.removeEventListener('gesturechange', onGesture, true);
      win.removeEventListener('gestureend', onGesture, true);
      win.removeEventListener('contextmenu', onContextMenu);
      win.removeEventListener('mousedown', onPointerDown, true);
      win.removeEventListener('auxclick', onAuxClick, true);
      win.removeEventListener('beforeunload', onBeforeUnload);
      doc.removeEventListener('fullscreenchange', syncKeyboardLock);
      try {
        keyboard?.unlock();
      } catch {
        // Ignore unlock errors on teardown.
      }
    },
  };
}
