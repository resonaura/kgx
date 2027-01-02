/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync } from 'node:fs';
import { appKitBridge, findAppKitWindow, type Pointer } from '@kgx/platform-materials';

export interface MacFileDragOptions {
  readonly windowTitle?: string;
  readonly iconPath?: string;
  readonly iconSize?: number;
}

let dragSourceClass: Pointer = null;
let dragSourceInstance: Pointer = null;
let dragSourceImp: unknown = null;

function ensureDragSource(
  koffi: typeof import('koffi'),
  bridge: ReturnType<typeof appKitBridge>,
): Pointer {
  if (dragSourceInstance) return dragSourceInstance;
  const objc = koffi.load('/usr/lib/libobjc.A.dylib');
  const sel = objc.func('void *sel_registerName(const char *)');
  const allocClass = objc.func('void *objc_allocateClassPair(void *, const char *, size_t)');
  const addMethod = objc.func('bool class_addMethod(void *, void *, void *, const char *)');
  const registerClass = objc.func('void objc_registerClassPair(void *)');

  let cls: Pointer = bridge.klass('KgxFileDragSource');
  if (!cls) {
    cls = allocClass(bridge.klass('NSObject'), 'KgxFileDragSource', 0);
    if (!cls) return null;
    const proto = koffi.proto(
      'ulong KgxDragSourceMask(void *self, void *cmd, void *session, long context)',
    );
    // NSDragOperationCopy (1) | NSDragOperationLink (2) | NSDragOperationGeneric (4) = 7
    const imp = koffi.register(() => 7, koffi.pointer(proto));
    dragSourceImp = imp;
    addMethod(cls, sel('draggingSession:sourceOperationMaskForDraggingContext:'), imp, 'Q@:@q');
    registerClass(cls);
  }
  dragSourceClass = cls;
  const alloc = bridge.id(dragSourceClass, 'alloc');
  dragSourceInstance = bridge.id(alloc, 'init');
  void dragSourceImp;
  return dragSourceInstance;
}

/**
 * Elevates or restores a native macOS `NSWindow` to always-on-top status level
 * (`NSStatusWindowLevel = 25`, visible across all Spaces, fullscreen apps, System Settings, and
 * modal sheets while staying below system menus and drag ghosts).
 */
export async function setMacWindowFloating(
  floating: boolean,
  windowTitle?: string,
): Promise<boolean> {
  if (process.platform !== 'darwin') return false;
  try {
    const koffi = await import('koffi');
    const bridge = appKitBridge(koffi);
    const objc = koffi.load('/usr/lib/libobjc.A.dylib');
    const sel = objc.func('void *sel_registerName(const char *)');
    const setLong = objc.func('objc_msgSend', 'void', ['void *', 'void *', 'long']);
    const setUlong = objc.func('objc_msgSend', 'void', ['void *', 'void *', 'ulong']);
    const setBool = objc.func('objc_msgSend', 'void', ['void *', 'void *', 'bool']);

    return bridge.withAutoreleasePool(() => {
      const app = bridge.id(bridge.klass('NSApplication'), 'sharedApplication');
      const win =
        (windowTitle ? findAppKitWindow(bridge, windowTitle) : null) ??
        bridge.id(app, 'keyWindow') ??
        bridge.id(app, 'mainWindow');
      if (!win) return false;
      // NSStatusWindowLevel = 25 (floats above System Settings, Finder, palettes & fullscreen apps)
      setLong(win, sel('setLevel:'), floating ? 25 : 0);
      // NSWindowCollectionBehaviorCanJoinAllSpaces (1 << 0) | FullScreenAuxiliary (1 << 8)
      setUlong(win, sel('setCollectionBehavior:'), floating ? (1 << 0) | (1 << 8) : 0);
      setBool(win, sel('setHidesOnDeactivate:'), false);
      if (floating) bridge.send(win, 'orderFrontRegardless');
      return true;
    });
  } catch {
    return false;
  }
}

/**
 * Shows or hides (`orderOut:`) a native macOS `NSWindow` without destroying the underlying
 * runtime window handle (stops `CVDisplayLink` via occlusion change while keeping teardown clean).
 */
export async function setMacWindowVisible(
  visible: boolean,
  windowTitle?: string,
): Promise<boolean> {
  if (process.platform !== 'darwin') return false;
  try {
    const koffi = await import('koffi');
    const bridge = appKitBridge(koffi);
    const objc = koffi.load('/usr/lib/libobjc.A.dylib');
    const sel = objc.func('void *sel_registerName(const char *)');
    const msgObj = objc.func('objc_msgSend', 'void', ['void *', 'void *', 'void *']);

    return bridge.withAutoreleasePool(() => {
      const app = bridge.id(bridge.klass('NSApplication'), 'sharedApplication');
      const win =
        (windowTitle ? findAppKitWindow(bridge, windowTitle) : null) ??
        bridge.id(app, 'keyWindow') ??
        bridge.id(app, 'mainWindow');
      if (!win) return false;
      if (visible) {
        bridge.send(win, 'orderFrontRegardless');
      } else {
        msgObj(win, sel('orderOut:'), null);
      }
      return true;
    });
  } catch {
    return false;
  }
}

/**
 * Starts a native macOS AppKit file dragging session (`NSView beginDraggingSessionWithItems:`)
 * for `filePath` so the user can drag an `.app` bundle or file straight out of a KazumiGX window
 * into macOS System Settings (e.g. Privacy & Security -> Accessibility), Finder, or Dock.
 */
export async function startMacFileDrag(
  filePath: string,
  options: MacFileDragOptions = {},
): Promise<boolean> {
  if (process.platform !== 'darwin' || !filePath || !existsSync(filePath)) return false;
  try {
    const koffi = await import('koffi');
    const bridge = appKitBridge(koffi);
    const objc = koffi.load('/usr/lib/libobjc.A.dylib');

    const nsPoint = koffi.struct({ x: 'double', y: 'double' });
    const nsSize = koffi.struct({ width: 'double', height: 'double' });
    const nsRect = koffi.struct({ origin: nsPoint, size: nsSize });

    const sel = objc.func('void *sel_registerName(const char *)');
    const msgIdStr = objc.func('objc_msgSend', 'void *', ['void *', 'void *', 'str']);
    const msgIdObj = objc.func('objc_msgSend', 'void *', ['void *', 'void *', 'void *']);
    const msgPoint = objc.func('objc_msgSend', nsPoint, ['void *', 'void *']);
    const msgLong = objc.func('objc_msgSend', 'long', ['void *', 'void *']);
    const msgConvertPoint = objc.func('objc_msgSend', nsPoint, [
      'void *',
      'void *',
      nsPoint,
      'void *',
    ]);
    const msgSynthMouse = objc.func('objc_msgSend', 'void *', [
      'void *',
      'void *',
      'ulong',
      nsPoint,
      'ulong',
      'double',
      'long',
      'void *',
      'long',
      'long',
      'float',
    ]);
    const msgSetSize = objc.func('objc_msgSend', 'void', ['void *', 'void *', nsSize]);
    const msgSetDragFrame = objc.func('objc_msgSend', 'void', [
      'void *',
      'void *',
      nsRect,
      'void *',
    ]);
    const msgBeginDrag = objc.func('objc_msgSend', 'void *', [
      'void *',
      'void *',
      'void *',
      'void *',
      'void *',
    ]);

    return bridge.withAutoreleasePool(() => {
      const app = bridge.id(bridge.klass('NSApplication'), 'sharedApplication');
      const win =
        (options.windowTitle ? findAppKitWindow(bridge, options.windowTitle) : null) ??
        bridge.id(app, 'keyWindow') ??
        bridge.id(app, 'mainWindow');
      if (!win) return false;
      const view = bridge.id(win, 'contentView');
      if (!view) return false;

      let event = bridge.id(app, 'currentEvent');
      const eventType = event ? Number(msgLong(event, sel('type'))) : 0;
      // AppKit requires NSLeftMouseDown (1) or NSLeftMouseDragged (6) for beginDraggingSession.
      if (!event || (eventType !== 1 && eventType !== 6)) {
        const loc = msgPoint(win, sel('mouseLocationOutsideOfEventStream')) as {
          x: number;
          y: number;
        };
        const winNum = Number(msgLong(win, sel('windowNumber')));
        event = msgSynthMouse(
          bridge.klass('NSEvent'),
          sel(
            'mouseEventWithType:location:modifierFlags:timestamp:windowNumber:context:eventNumber:clickCount:pressure:',
          ),
          1, // NSEventTypeLeftMouseDown
          loc,
          0,
          0,
          winNum,
          null,
          0,
          1,
          1.0,
        );
      }
      if (!event) return false;

      const nsPath: Pointer = msgIdStr(
        bridge.klass('NSString'),
        sel('stringWithUTF8String:'),
        filePath,
      );
      if (!nsPath) return false;
      const fileUrl: Pointer = msgIdObj(bridge.klass('NSURL'), sel('fileURLWithPath:'), nsPath);
      if (!fileUrl) return false;

      const dragItemAlloc = bridge.id(bridge.klass('NSDraggingItem'), 'alloc');
      const dragItem: Pointer = msgIdObj(dragItemAlloc, sel('initWithPasteboardWriter:'), fileUrl);
      if (!dragItem) return false;

      try {
        const iconSize = options.iconSize ?? 64;
        let iconImage: Pointer = null;
        let ownsIcon = false;
        if (options.iconPath && existsSync(options.iconPath)) {
          const nsIconPath: Pointer = msgIdStr(
            bridge.klass('NSString'),
            sel('stringWithUTF8String:'),
            options.iconPath,
          );
          if (nsIconPath) {
            iconImage = msgIdObj(
              bridge.id(bridge.klass('NSImage'), 'alloc'),
              sel('initWithContentsOfFile:'),
              nsIconPath,
            );
            ownsIcon = Boolean(iconImage);
          }
        }
        if (!iconImage) {
          const workspace = bridge.id(bridge.klass('NSWorkspace'), 'sharedWorkspace');
          iconImage = msgIdObj(workspace, sel('iconForFile:'), nsPath);
        }
        if (iconImage) {
          msgSetSize(iconImage, sel('setSize:'), { width: iconSize, height: iconSize });
        }

        const locInWindow = msgPoint(event, sel('locationInWindow')) as { x: number; y: number };
        const locInView = msgConvertPoint(
          view,
          sel('convertPoint:fromView:'),
          locInWindow,
          null,
        ) as { x: number; y: number };

        msgSetDragFrame(
          dragItem,
          sel('setDraggingFrame:contents:'),
          {
            origin: { x: locInView.x - iconSize / 2, y: locInView.y - iconSize / 2 },
            size: { width: iconSize, height: iconSize },
          },
          iconImage,
        );
        if (ownsIcon && iconImage) bridge.send(iconImage, 'release');

        const items: Pointer = msgIdObj(bridge.klass('NSArray'), sel('arrayWithObject:'), dragItem);
        const source = ensureDragSource(koffi, bridge);
        if (!items || !source) return false;

        const session: Pointer = msgBeginDrag(
          view,
          sel('beginDraggingSessionWithItems:event:source:'),
          items,
          event,
          source,
        );
        return Boolean(session);
      } finally {
        bridge.send(dragItem, 'release');
      }
    });
  } catch {
    return false;
  }
}
