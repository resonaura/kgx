/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { parseReport } from './parse.js';
import type {
  Compositor,
  CompositorState,
  DesktopGesture,
  RemoteClipboardPull,
  ShortcutEvent,
  WindowWish,
} from '@kgx/spaces';

/** The methods of the `KazumiGXRenderer` of `@kgx/native` that this package needs. */
export interface CompositorRenderer {
  hasCompositor(): boolean;
  startCompositor(callback: (report: string) => void, x11: boolean): void;
  sendCompositorCommand(json: string): void;
  stopCompositor(): void;
  pointerPosition?: () => readonly number[] | null;
}

export interface CompositorOptions {
  /** Runs programs of X11 too, through XWayland. On unless it is false. */
  readonly x11?: boolean;
}

/** Whole points: the compositor places windows on them. */
const whole = (length: number): number => Math.round(length);

/**
 * Starts the compositor inside the window of a renderer that has been initialised. It throws in
 * builds of the engine without it; when it fails later, the state has an `error`.
 */
export function createCompositor(
  renderer: CompositorRenderer,
  { x11 = true }: CompositorOptions = {},
): Compositor {
  if (!renderer.hasCompositor()) {
    throw new Error('This build of @kgx/native has no compositor: it needs Linux.');
  }
  let state: CompositorState = { windows: [] };
  let stopped = false;
  const listeners = new Set<() => void>();
  const gestures = new Set<(event: DesktopGesture) => void>();
  const wishes = new Set<(wish: WindowWish) => void>();
  const clipboardPulls = new Set<(request: RemoteClipboardPull) => void>();
  const keys = new Map<(event: ShortcutEvent) => void, readonly string[]>();

  const send = (command: Readonly<Record<string, unknown>>): void => {
    if (!stopped) renderer.sendCompositorCommand(JSON.stringify(command));
  };
  const sendKeys = (): void =>
    send({ type: 'shortcuts', keys: [...new Set([...keys.values()].flat())] });

  renderer.startCompositor((json) => {
    if (stopped) return;
    const report = parseReport(json);
    if (!('type' in report)) {
      state = report;
      for (const listener of listeners) listener();
      return;
    }
    if (report.type === 'clipboard-pull') {
      for (const listener of clipboardPulls) listener(report);
      return;
    }
    if (report.type === 'hold' || report.type === 'fill' || report.type === 'files') {
      for (const listener of wishes) listener(report);
      return;
    }
    if (report.type !== 'pressed' && report.type !== 'released') {
      for (const listener of gestures) listener(report);
      return;
    }
    // Opening a switcher replaces its subscription during dispatch.
    const matching = [...keys].filter(
      ([, wanted]) => report.type === 'released' || wanted.includes(report.shortcut),
    );
    for (const [listener] of matching) listener(report);
  }, x11);

  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    place: (window, x, y) => send({ type: 'place', window, x: whole(x), y: whole(y) }),
    resize: (window, width, height) =>
      send({
        type: 'resize',
        window,
        width: Math.max(1, whole(width)),
        height: Math.max(1, whole(height)),
      }),
    focus: (window) => send({ type: 'focus', window }),
    blur: (window) => send({ type: 'blur', window }),
    maximize: (window, on) => send({ type: 'maximize', window, on }),
    minimize: (window) => send({ type: 'minimize', window }),
    close: (window) => send({ type: 'close', window }),
    placeScreens: (screens) =>
      send({
        type: 'screens',
        screens: screens.map(({ id, frame }) => ({
          name: id,
          x: whole(frame.x),
          y: whole(frame.y),
          width: Math.max(1, whole(frame.width)),
          height: Math.max(1, whole(frame.height)),
        })),
      }),
    setDecorationPolicy: (policy) => send({ type: 'decorations', policy }),
    configureOutput: (config) =>
      send({
        type: 'configure-output',
        name: config.name,
        ...(config.x === undefined ? {} : { x: whole(config.x) }),
        ...(config.y === undefined ? {} : { y: whole(config.y) }),
        ...(config.width === undefined ? {} : { width: Math.max(64, whole(config.width)) }),
        ...(config.height === undefined ? {} : { height: Math.max(64, whole(config.height)) }),
        ...(config.refreshMhz === undefined
          ? {}
          : { refreshMhz: Math.max(1000, whole(config.refreshMhz)) }),
        ...(config.scale === undefined ? {} : { scale: config.scale }),
        ...(config.transform === undefined ? {} : { transform: config.transform }),
        ...(config.dpms === undefined ? {} : { dpms: config.dpms }),
      }),
    createVirtualOutput: ({ id, width, height, refreshMhz }) =>
      send({
        type: 'create-virtual-output',
        ...(id === undefined ? {} : { id }),
        width: Math.max(320, whole(width)),
        height: Math.max(240, whole(height)),
        ...(refreshMhz === undefined ? {} : { refreshMhz: Math.max(15_000, whole(refreshMhz)) }),
      }),
    removeVirtualOutput: (name) => send({ type: 'remove-virtual-output', name }),
    configureInput: (config) =>
      send({
        type: 'configure-input',
        ...(config.naturalScroll === undefined ? {} : { naturalScroll: config.naturalScroll }),
        ...(config.tapToClick === undefined ? {} : { tapToClick: config.tapToClick }),
        ...(config.tapAndDrag === undefined ? {} : { tapAndDrag: config.tapAndDrag }),
        ...(config.tapDragLock === undefined ? {} : { tapDragLock: config.tapDragLock }),
        ...(config.clickfinger === undefined ? {} : { clickfinger: config.clickfinger }),
        ...(config.disableWhileTyping === undefined
          ? {}
          : { disableWhileTyping: config.disableWhileTyping }),
        ...(config.edgeScroll === undefined ? {} : { edgeScroll: config.edgeScroll }),
        ...(config.scrollFactor === undefined ? {} : { scrollFactor: config.scrollFactor }),
        ...(config.accelSpeed === undefined ? {} : { accelSpeed: config.accelSpeed }),
        ...(config.accelFlat === undefined ? {} : { accelFlat: config.accelFlat }),
        ...(config.leftHanded === undefined ? {} : { leftHanded: config.leftHanded }),
        ...(config.mouseNaturalScroll === undefined
          ? {}
          : { mouseNaturalScroll: config.mouseNaturalScroll }),
        ...(config.mouseScrollFactor === undefined
          ? {}
          : { mouseScrollFactor: config.mouseScrollFactor }),
        ...(config.mouseAccelSpeed === undefined
          ? {}
          : { mouseAccelSpeed: config.mouseAccelSpeed }),
        ...(config.mouseAccelFlat === undefined ? {} : { mouseAccelFlat: config.mouseAccelFlat }),
        ...(config.mouseLeftHanded === undefined
          ? {}
          : { mouseLeftHanded: config.mouseLeftHanded }),
        ...(config.mouseMiddleEmulation === undefined
          ? {}
          : { mouseMiddleEmulation: config.mouseMiddleEmulation }),
        ...(config.doubleClickMs === undefined ? {} : { doubleClickMs: whole(config.doubleClickMs) }),
        ...(config.keyboardLayout === undefined ? {} : { keyboardLayout: config.keyboardLayout }),
        ...(config.keyboardVariant === undefined
          ? {}
          : { keyboardVariant: config.keyboardVariant }),
        ...(config.keyboardModel === undefined ? {} : { keyboardModel: config.keyboardModel }),
        ...(config.keyboardOptions === undefined
          ? {}
          : { keyboardOptions: config.keyboardOptions }),
        ...(config.keyboardGroup === undefined ? {} : { keyboardGroup: config.keyboardGroup }),
        ...(config.keyStyle === undefined ? {} : { keyStyle: config.keyStyle }),
      }),
    lockSession: (locked, options) =>
      send({
        type: 'lock',
        locked,
        ...(options?.force === undefined ? {} : { force: options.force }),
      }),
    startCapture: ({ id, output, fps, pointer }) =>
      send({
        type: 'start-capture',
        id,
        output,
        ...(fps === undefined ? {} : { fps: Math.max(1, Math.min(120, whole(fps))) }),
        ...(pointer ? { pointer } : {}),
      }),
    stopCapture: (id) => send({ type: 'stop-capture', id }),
    pointerPosition: () => {
      const pos = renderer.pointerPosition?.();
      if (!pos || pos.length < 2) return null;
      const [x, y] = pos;
      return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)
        ? [x, y]
        : null;
    },
    setClipboard: ({ text, files, imagePngBase64 }) =>
      send({
        type: 'set-clipboard',
        ...(text === undefined ? {} : { text }),
        ...(files === undefined || files.length === 0 ? {} : { files }),
        ...(imagePngBase64 === undefined ? {} : { imagePngBase64 }),
      }),
    offerRemoteClipboard: ({ offerId, peerId, mimeTypes }) =>
      send({
        type: 'offer-remote-clipboard',
        offerId,
        peerId,
        mimeTypes: [...mimeTypes],
      }),
    resolveRemoteClipboard: (requestId, bytesBase64) =>
      send({
        type: 'resolve-remote-clipboard',
        requestId,
        ...(bytesBase64 === undefined ? {} : { bytesBase64 }),
      }),
    clipboardPulls: (listener) => {
      clipboardPulls.add(listener);
      return () => clipboardPulls.delete(listener);
    },
    gestures: (listener) => {
      gestures.add(listener);
      return () => gestures.delete(listener);
    },
    wishes: (listener) => {
      wishes.add(listener);
      if (wishes.size === 1) send({ type: 'holds', on: true });
      return () => {
        if (wishes.delete(listener) && wishes.size === 0) send({ type: 'holds', on: false });
      };
    },
    shortcuts: (wanted, listener) => {
      keys.set(listener, wanted);
      sendKeys();
      return () => {
        if (keys.delete(listener)) sendKeys();
      };
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      listeners.clear();
      keys.clear();
      gestures.clear();
      wishes.clear();
      clipboardPulls.clear();
      renderer.stopCompositor();
    },
  };
}
