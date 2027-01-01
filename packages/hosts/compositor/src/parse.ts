/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  ClientAppMenu,
  ClientWindowState,
  CompositorBackend,
  CompositorCapture,
  CompositorClipboard,
  CompositorOutput,
  CompositorOutputMode,
  CompositorState,
  DesktopGesture,
  Edge,
  Rect,
  RemoteClipboardPull,
  ShortcutEvent,
  WindowWish,
} from '@kgx/spaces';

type Fields = Readonly<Record<string, unknown>>;

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The parts of a window that let through what is behind, as `[x, y, width, height]`. */
function partsOf(value: unknown): readonly Rect[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.map((part: unknown): Rect => {
    const numbers = Array.isArray(part) ? part.filter((side) => Number.isFinite(side)) : [];
    const [x, y, width, height] = numbers;
    if (numbers.length !== 4) throw new TypeError('The compositor sent a part without a place.');
    return { x, y, width, height };
  });
}

function appMenuOf(value: unknown): ClientAppMenu | undefined {
  if (!isFields(value)) return undefined;
  const service = typeof value.service === 'string' ? value.service : '';
  const path = typeof value.path === 'string' ? value.path : '';
  if (service === '' || path === '') return undefined;
  const kind = value.kind === 'gtk' ? 'gtk' : 'dbusmenu';
  const appPath =
    typeof value.appPath === 'string' && value.appPath !== '' ? value.appPath : undefined;
  const windowPath =
    typeof value.windowPath === 'string' && value.windowPath !== '' ? value.windowPath : undefined;
  return {
    kind,
    service,
    path,
    ...(appPath === undefined ? {} : { appPath }),
    ...(windowPath === undefined ? {} : { windowPath }),
  };
}

function windowOf(value: unknown): ClientWindowState {
  if (!isFields(value)) throw new TypeError('The compositor sent a window that is none.');
  const number = (key: string): number => {
    const field = value[key];
    if (typeof field === 'number' && Number.isFinite(field)) return field;
    throw new TypeError(`The compositor sent a window without ${key}.`);
  };
  const text = (key: string): string | undefined => {
    const field = value[key];
    return typeof field === 'string' ? field : undefined;
  };
  return {
    id: number('id'),
    kind: value.kind === 'x11' ? 'x11' : 'wayland',
    title: text('title'),
    appId: text('appId'),
    x: number('x'),
    y: number('y'),
    width: number('width'),
    height: number('height'),
    focused: value.focused === true,
    minimized: value.minimized === true,
    maximized: value.maximized === true,
    fullscreen: value.fullscreen === true,
    wantsFrame: value.wantsFrame === true,
    backdrop: partsOf(value.backdrop),
    ...(typeof value.x11WindowId === 'number' && Number.isInteger(value.x11WindowId)
      ? { x11WindowId: value.x11WindowId }
      : {}),
    ...(appMenuOf(value.appMenu) === undefined ? {} : { appMenu: appMenuOf(value.appMenu) }),
  };
}

function modeOf(value: unknown): CompositorOutputMode | undefined {
  if (!isFields(value)) return undefined;
  const { width, height, refreshMhz, preferred } = value;
  if (
    typeof width !== 'number' ||
    !Number.isFinite(width) ||
    typeof height !== 'number' ||
    !Number.isFinite(height) ||
    typeof refreshMhz !== 'number' ||
    !Number.isFinite(refreshMhz)
  ) {
    return undefined;
  }
  return { width, height, refreshMhz, preferred: preferred === true };
}

function outputOf(value: unknown): CompositorOutput | undefined {
  if (!isFields(value)) return undefined;
  const num = (key: string): number | undefined => {
    const field = value[key];
    return typeof field === 'number' && Number.isFinite(field) ? field : undefined;
  };
  const str = (key: string): string => (typeof value[key] === 'string' ? value[key] : '');
  const name = str('name');
  const [x, y, width, height, scale] = [
    num('x'),
    num('y'),
    num('width'),
    num('height'),
    num('scale'),
  ];
  const currentMode = modeOf(value.currentMode);
  if (
    name === '' ||
    x === undefined ||
    y === undefined ||
    width === undefined ||
    height === undefined ||
    scale === undefined ||
    currentMode === undefined
  ) {
    return undefined;
  }
  const modes = Array.isArray(value.modes)
    ? value.modes.flatMap((m: unknown) => {
        const parsed = modeOf(m);
        return parsed ? [parsed] : [];
      })
    : [];
  return {
    name,
    identity: str('identity') || name,
    make: str('make'),
    model: str('model'),
    serial: str('serial'),
    x,
    y,
    width,
    height,
    scale,
    transform: str('transform') || 'normal',
    dpms: value.dpms !== false,
    virtual: value.virtual === true,
    currentMode,
    modes,
  };
}

function captureOf(value: unknown): CompositorCapture | undefined {
  if (!isFields(value)) return undefined;
  const { id, output, socket, width, height, fps, pixelFormat } = value;
  if (
    typeof id !== 'string' ||
    typeof output !== 'string' ||
    typeof socket !== 'string' ||
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    typeof fps !== 'number' ||
    typeof pixelFormat !== 'string'
  ) {
    return undefined;
  }
  return { id, output, socket, width, height, fps, pixelFormat };
}

function clipboardOf(value: unknown): CompositorClipboard | undefined {
  if (!isFields(value)) return undefined;
  const { sequence, kind, text, files, imagePngBase64, mimeTypes, sourceApp, remote } = value;
  if (
    typeof sequence !== 'number' ||
    !Number.isFinite(sequence) ||
    (kind !== 'text' && kind !== 'files' && kind !== 'image')
  ) {
    return undefined;
  }
  const parsedFiles = Array.isArray(files)
    ? files.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
    : undefined;
  const parsedMimes = Array.isArray(mimeTypes)
    ? mimeTypes.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
    : undefined;
  return {
    sequence,
    kind,
    ...(typeof text === 'string' ? { text } : {}),
    ...(parsedFiles && parsedFiles.length > 0 ? { files: parsedFiles } : {}),
    ...(typeof imagePngBase64 === 'string' && imagePngBase64.length > 0 ? { imagePngBase64 } : {}),
    ...(parsedMimes && parsedMimes.length > 0 ? { mimeTypes: parsedMimes } : {}),
    ...(typeof sourceApp === 'string' && sourceApp.length > 0 ? { sourceApp } : {}),
    ...(remote === true ? { remote: true } : {}),
  };
}

function pointOf(value: unknown): { readonly x: number; readonly y: number } {
  const [x, y]: readonly unknown[] = Array.isArray(value) ? value : [];
  if (typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y))
    return { x, y };
  throw new TypeError('The compositor sent a pointer without a place.');
}

/** The sides that are held, which come as left, right, top and bottom. */
function edgeOf(value: unknown): Edge | null {
  const [w, e, n, s]: readonly unknown[] = Array.isArray(value) ? value : [];
  const lying = n === true ? 'n' : s === true ? 's' : '';
  const standing = w === true ? 'w' : e === true ? 'e' : '';
  return lying === '' ? standing || null : `${lying}${standing}`;
}

function wishOf(value: Fields): WindowWish | undefined {
  const { window, hold, maximize, files, paths } = value;
  if (files === 'move' || files === 'end' || files === 'cancel') {
    const names: readonly unknown[] = Array.isArray(paths) ? paths : [];
    const texts = names.filter((path) => typeof path === 'string');
    return { type: 'files', phase: files, paths: texts, to: pointOf(value.to) };
  }
  if (typeof window !== 'number') return undefined;
  if (typeof maximize === 'boolean') return { type: 'fill', window, on: maximize };
  if (hold !== 'start' && hold !== 'move' && hold !== 'end' && hold !== 'cancel') return undefined;
  return {
    type: 'hold',
    window,
    phase: hold,
    edge: edgeOf(value.edges),
    from: pointOf(value.from),
    to: pointOf(value.to),
    alt: value.alt === true,
    meta: value.meta === true,
  };
}

/** Reads what `@kgx/native` reports: the state, a key of the shell, or what a program asks for. */
export function parseReport(
  json: string,
): CompositorState | ShortcutEvent | DesktopGesture | WindowWish | RemoteClipboardPull {
  const value: unknown = JSON.parse(json);
  if (!isFields(value)) throw new TypeError('The compositor sent something else than its state.');
  if (
    typeof value.clipboardPull === 'number' &&
    typeof value.offerId === 'string' &&
    typeof value.peerId === 'string' &&
    typeof value.mime === 'string'
  ) {
    return {
      type: 'clipboard-pull',
      requestId: value.clipboardPull,
      offerId: value.offerId,
      peerId: value.peerId,
      mime: value.mime,
    };
  }
  const { gesture, x, y, scale } = value;
  if (gesture === 'begin' || gesture === 'end' || gesture === 'cancel') return { type: gesture };
  if (
    gesture === 'swipe' &&
    typeof x === 'number' &&
    typeof y === 'number' &&
    Number.isFinite(x) &&
    Number.isFinite(y)
  )
    return { type: gesture, x, y };
  if (gesture === 'pinch' && typeof scale === 'number' && Number.isFinite(scale) && scale > 0)
    return { type: gesture, scale };
  if (typeof value.shortcut === 'string') return { type: 'pressed', shortcut: value.shortcut };
  if (value.released === true) return { type: 'released' };
  const wish = wishOf(value);
  if (wish) return wish;
  if (!Array.isArray(value.windows)) throw new TypeError('The compositor sent no windows.');
  const backend: CompositorBackend | undefined =
    value.backend === 'drm' || value.backend === 'nested' ? value.backend : undefined;
  const outputs = Array.isArray(value.outputs)
    ? value.outputs.flatMap((o: unknown) => {
        const parsed = outputOf(o);
        return parsed ? [parsed] : [];
      })
    : undefined;
  const captures = Array.isArray(value.captures)
    ? value.captures.flatMap((c: unknown) => {
        const parsed = captureOf(c);
        return parsed ? [parsed] : [];
      })
    : undefined;
  const clipboard = clipboardOf(value.clipboard);
  return {
    ...(backend === undefined ? {} : { backend }),
    socket: typeof value.socket === 'string' ? value.socket : undefined,
    display: typeof value.display === 'number' ? value.display : undefined,
    error: typeof value.error === 'string' ? value.error : undefined,
    ...(typeof value.locked === 'boolean' ? { locked: value.locked } : {}),
    ...(outputs === undefined ? {} : { outputs }),
    ...(captures === undefined ? {} : { captures }),
    ...(clipboard === undefined ? {} : { clipboard }),
    windows: value.windows.map(windowOf),
  };
}
