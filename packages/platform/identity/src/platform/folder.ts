/* SPDX-License-Identifier: Apache-2.0. */
import { execFile } from 'node:child_process';
import { access, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import type { DesktopPlatform } from '../bundle/desktop.js';

const execFileAsync = promisify(execFile);

/** Executes a system command with exact argument vector (never through a shell). */
export type CommandRunner = (command: string, args: readonly string[]) => Promise<void>;

const defaultRun: CommandRunner = async (command, args) => {
  await execFileAsync(command, [...args]);
};

function checkSingleLine(value: string, field: string): void {
  if (/[\r\n\0]/.test(value)) {
    throw new Error(`${field} must not contain line breaks or NUL characters.`);
  }
}

export interface DesktopIniOptions {
  /** Icon path (`.dll` or `.ico`), absolute or relative to the folder. */
  readonly icon: string;
  /** Resource group id (negative, e.g. `-3` for `icons.dll,-3`) or zero-based index; 0 by default. */
  readonly index?: number;
  /** Optional Explorer hover tooltip. */
  readonly tip?: string;
}

/**
 * Windows `desktop.ini` contents for a custom folder icon. Writes both `IconResource` (Vista on)
 * and `IconFile`/`IconIndex` (Windows 95 through XP) so every Windows version shows the icon.
 */
export function windowsDesktopIni(options: DesktopIniOptions): string {
  const index = options.index ?? 0;
  if (!options.icon.trim()) throw new Error('Folder icon path is required.');
  if (!Number.isInteger(index))
    throw new Error(`Folder icon index must be an integer, not ${index}.`);
  checkSingleLine(options.icon, 'Folder icon path');
  if (options.tip) checkSingleLine(options.tip, 'Folder tip');
  const lines = [
    '[.ShellClassInfo]',
    `IconResource=${options.icon},${index}`,
    `IconFile=${options.icon}`,
    `IconIndex=${index}`,
    ...(options.tip ? [`InfoTip=${options.tip}`] : []),
  ];
  return `${lines.join('\r\n')}\r\n`;
}

function isAscii(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) if (text.charCodeAt(i) > 0x7f) return false;
  return true;
}

/**
 * Encodes `desktop.ini` bytes: plain ASCII when every character fits (so Windows 95 through ME
 * read it), or UTF-16LE with BOM when Unicode characters are present (Windows 2000 on).
 */
export function encodeDesktopIni(text: string): Uint8Array {
  if (isAscii(text)) return new TextEncoder().encode(text);
  const out = new Uint8Array(2 + text.length * 2);
  out[0] = 0xff;
  out[1] = 0xfe;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    out[2 + i * 2] = code & 0xff;
    out[3 + i * 2] = code >>> 8;
  }
  return out;
}

/** Freedesktop `.directory` file read by KDE/Dolphin and LXQt file managers. */
export function linuxDirectoryEntry(icon: string, comment?: string): string {
  if (!icon.trim()) throw new Error('Folder icon path is required.');
  checkSingleLine(icon, 'Folder icon path');
  if (comment) checkSingleLine(comment, 'Folder comment');
  const escape = (value: string) =>
    value.replace(/\\/g, '\\\\').replace(/\t/g, '\\t').replace(/^ /, '\\s');
  const lines = [
    '[Desktop Entry]',
    `Icon=${escape(icon)}`,
    ...(comment ? [`Comment=${escape(comment)}`] : []),
  ];
  return `${lines.join('\n')}\n`;
}

const MACOS_SET_ICON_JXA = [
  'function run(argv) {',
  '  ObjC.import("AppKit");',
  '  var image = $.NSImage.alloc.initWithContentsOfFile($(argv[0]));',
  '  if (image.isNil()) throw new Error("Could not load icon image: " + argv[0]);',
  '  var ok = $.NSWorkspace.sharedWorkspace.setIconForFileOptions(image, $(argv[1]), 0);',
  '  if (!ok) throw new Error("Could not set folder icon on: " + argv[1]);',
  '}',
].join('\n');

export interface FolderIconOptions {
  /** Path to the icon file (`.icns`/`.png` on macOS, `.dll`/`.ico` on Windows, `.png` on Linux). */
  readonly icon: string;
  /** Resource group id (negative, e.g. `-3`) or zero-based index on Windows; 0 by default. */
  readonly index?: number;
  /** Optional tooltip / comment shown by Explorer or Dolphin. */
  readonly tip?: string;
  /** Target platform; this machine's by default. */
  readonly platform?: DesktopPlatform;
  /** Command runner for OS utilities (`attrib`, `gio`, `osascript`); defaults to `execFile`. */
  readonly run?: CommandRunner;
}

export interface FolderIconResult {
  readonly platform: DesktopPlatform;
  /** Platform mechanisms applied, e.g. `desktop.ini`, `attrib`, `.directory`, `gio`, `finder-icon`. */
  readonly applied: readonly string[];
}

function hostPlatform(): DesktopPlatform {
  if (process.platform === 'darwin' || process.platform === 'win32') return process.platform;
  return 'linux';
}

/**
 * Applies a custom icon to an existing folder:
 * - macOS: sets the Finder custom icon via AppKit (`NSWorkspace.setIcon`).
 * - Windows: writes `desktop.ini` and sets `+h +s` on it plus `+r` on the folder via `attrib`.
 * - Linux: writes `.directory` (KDE/Dolphin) and sets GIO `metadata::custom-icon` when `gio` is present.
 */
export async function applyFolderIcon(
  folder: string,
  options: FolderIconOptions,
): Promise<FolderIconResult> {
  const dir = resolve(folder);
  const info = await stat(dir);
  if (!info.isDirectory()) throw new Error(`Not a folder: ${dir}`);
  const platform = options.platform ?? hostPlatform();
  const applied: string[] = [];

  if (platform === 'win32') {
    const iniPath = join(dir, 'desktop.ini');
    await writeFile(
      iniPath,
      encodeDesktopIni(
        windowsDesktopIni({ icon: options.icon, index: options.index, tip: options.tip }),
      ),
    );
    applied.push('desktop.ini');
    const runner = options.run ?? (process.platform === 'win32' ? defaultRun : undefined);
    if (runner) {
      await runner('attrib', ['+h', '+s', iniPath]);
      await runner('attrib', ['+r', dir]);
      applied.push('attrib');
    }
    return { platform, applied };
  }

  if (platform === 'linux') {
    const isPath = options.icon.includes('/') || options.icon.includes('\\');
    const iconValue = isPath ? resolve(options.icon) : options.icon;
    await writeFile(join(dir, '.directory'), linuxDirectoryEntry(iconValue, options.tip));
    applied.push('.directory');
    const runner = options.run ?? (process.platform === 'linux' ? defaultRun : undefined);
    if (runner) {
      try {
        await runner('gio', [
          'set',
          '-t',
          'string',
          dir,
          isPath ? 'metadata::custom-icon' : 'metadata::custom-icon-name',
          isPath ? pathToFileURL(iconValue).href : iconValue,
        ]);
        applied.push('gio');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    }
    return { platform, applied };
  }

  const iconPath = resolve(options.icon);
  await access(iconPath);
  const runner = options.run ?? (process.platform === 'darwin' ? defaultRun : undefined);
  if (!runner) throw new Error('Setting a macOS custom folder icon requires macOS.');
  await runner('/usr/bin/osascript', [
    '-l',
    'JavaScript',
    '-e',
    MACOS_SET_ICON_JXA,
    '--',
    iconPath,
    dir,
  ]);
  applied.push('finder-icon');
  return { platform, applied };
}
