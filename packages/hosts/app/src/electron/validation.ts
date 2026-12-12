/* SPDX-License-Identifier: Apache-2.0. */
import type { AppNotification, OpenDialogOptions, SaveDialogOptions } from '../port/services.js';
import type { AppRequest } from './protocol.js';
import type { OpenFilesOptions } from '../port/files.js';
import { parseAppMenu, parseTrayOptions } from '../port/shell.js';

function invalid(): never {
  throw new TypeError('Invalid app host request.');
}

function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  if (Object.keys(value).some((key) => !keys.includes(key))) invalid();
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  if (typeof value !== 'string' || value.length > 1024 * 1024) invalid();
  return value;
}

function optionalText(value: unknown): string | undefined {
  return value === undefined ? undefined : text(value);
}

function optionalFlag(value: unknown): boolean | undefined {
  if (value !== undefined && typeof value !== 'boolean') invalid();
  return value;
}

function notification(value: unknown): AppNotification {
  const raw = record(value, ['tag', 'title', 'body', 'actions']);
  let actions: AppNotification['actions'];
  if (raw.actions !== undefined) {
    if (!Array.isArray(raw.actions) || raw.actions.length > 32) invalid();
    actions = raw.actions.map((value) => {
      const action = record(value, ['id', 'label']);
      return { id: text(action.id), label: text(action.label) };
    });
  }
  return { tag: text(raw.tag), title: text(raw.title), body: optionalText(raw.body), actions };
}

function openOptions(value: unknown): OpenDialogOptions | undefined {
  if (value === undefined) return undefined;
  const raw = record(value, ['files', 'directories', 'multiple', 'prompt']);
  return {
    files: optionalFlag(raw.files),
    directories: optionalFlag(raw.directories),
    multiple: optionalFlag(raw.multiple),
    prompt: optionalText(raw.prompt),
  };
}

function saveOptions(value: unknown): SaveDialogOptions {
  const raw = record(value, ['title', 'defaultName', 'defaultDirectory', 'filters']);
  let filters: SaveDialogOptions['filters'];
  if (raw.filters !== undefined) {
    if (!Array.isArray(raw.filters) || raw.filters.length > 64) invalid();
    filters = raw.filters.map((value) => {
      const filter = record(value, ['name', 'extensions']);
      if (!Array.isArray(filter.extensions) || filter.extensions.length > 64) invalid();
      return { name: text(filter.name), extensions: filter.extensions.map(text) };
    });
  }
  return {
    title: text(raw.title),
    defaultName: text(raw.defaultName),
    defaultDirectory: optionalText(raw.defaultDirectory),
    filters,
  };
}

function fileOptions(value: unknown): OpenFilesOptions | undefined {
  if (value === undefined) return undefined;
  const raw = record(value, ['multiple', 'prompt']);
  return { multiple: optionalFlag(raw.multiple), prompt: optionalText(raw.prompt) };
}

/** Validate every IPC argument before calling a privileged API; reject unknown fields too. */
export function parseAppRequest(value: unknown): AppRequest {
  const raw = record(value, ['op', 'args']);
  if (!Array.isArray(raw.args)) invalid();
  const args = raw.args;
  switch (raw.op) {
    case 'window.activate':
    case 'window.minimize':
    case 'window.zoom':
    case 'window.toggleFullscreen':
    case 'window.state':
    case 'clipboard.readText':
    case 'appearance.colorScheme':
    case 'lifecycle.quit':
    case 'lifecycle.watchQuit':
    case 'instance.requestLock':
    case 'launch.watch':
    case 'tray.remove':
    case 'power.onBattery':
    case 'power.idleSeconds':
      if (args.length !== 0) invalid();
      return { op: raw.op, args: [] };
    case 'window.setTitle':
    case 'clipboard.writeText':
    case 'notifications.dismiss':
    case 'secureStorage.get':
    case 'secureStorage.delete':
      if (args.length !== 1) invalid();
      return { op: raw.op, args: [text(args[0])] };
    case 'secureStorage.set':
      if (args.length !== 2) invalid();
      return { op: raw.op, args: [text(args[0]), text(args[1])] };
    case 'notifications.notify':
      if (args.length !== 1) invalid();
      return { op: raw.op, args: [notification(args[0])] };
    case 'dialogs.openPaths':
      if (args.length > 1) invalid();
      return { op: raw.op, args: [openOptions(args[0])] };
    case 'dialogs.savePath':
      if (args.length !== 1) invalid();
      return { op: raw.op, args: [saveOptions(args[0])] };
    case 'files.open':
      if (args.length > 1) invalid();
      return { op: raw.op, args: [fileOptions(args[0])] };
    case 'applicationMenu.set':
      if (args.length !== 1) invalid();
      return { op: raw.op, args: [parseAppMenu(args[0])] };
    case 'tray.set':
      if (args.length !== 1) invalid();
      return { op: raw.op, args: [parseTrayOptions(args[0])] };
    case 'lifecycle.quitReady':
      if (args.length !== 1 || !Number.isSafeInteger(args[0]) || Number(args[0]) < 1) invalid();
      return { op: raw.op, args: [Number(args[0])] };
    case 'files.save':
      if (args.length !== 2 || !(args[1] instanceof Uint8Array)) invalid();
      return { op: raw.op, args: [saveOptions(args[0]), args[1]] };
    default:
      return invalid();
  }
}
