/* SPDX-License-Identifier: Apache-2.0. */
import type { AppIdentity } from '../config/identity.js';

/** Version as Windows stores it: four 16-bit parts, the build last. */
export function windowsVersion(identity: AppIdentity): {
  readonly parts: readonly [number, number, number, number];
  readonly warning?: string;
} {
  const [major = 0, minor = 0, patch = 0] = (identity.version.split('-')[0] ?? '')
    .split('.')
    .map(Number);
  const fits = identity.build <= 65535;
  return {
    parts: [major, minor, patch, fits ? identity.build : 0],
    ...(fits ? {} : { warning: `Build ${identity.build} is above 65535; Windows shows build 0.` }),
  };
}

/** The strings of a Windows version resource, in the order Explorer lists them. */
export function versionStrings(identity: AppIdentity, fileName: string): [string, string][] {
  const { parts } = windowsVersion(identity);
  return [
    ['CompanyName', identity.creator],
    ['FileDescription', identity.description || identity.name],
    ['FileVersion', parts.join('.')],
    ['InternalName', fileName.replace(/\.[^.]+$/, '')],
    ['LegalCopyright', identity.copyright],
    ['OriginalFilename', fileName],
    ['ProductName', identity.name],
    ['ProductVersion', identity.version],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
}

/** Options for Bun's compiler, which writes the icon and version resource into the executable. */
export function bunWindowsOptions(identity: AppIdentity, icon: string) {
  return {
    icon,
    title: identity.name,
    publisher: identity.creator || identity.name,
    version: windowsVersion(identity).parts.join('.'),
    description: identity.description || identity.name,
    copyright: identity.copyright,
  };
}

const rcString = (value: string) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '""')}"`;

/**
 * A wide string literal with every character outside printable ASCII as a `\x` escape of its
 * UTF-16 unit, so rc.exe, llvm-rc and windres read it the same whatever their code page.
 */
function rcWide(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const unit = value.charCodeAt(i);
    const char = value.charAt(i);
    if (char === '"') out += '""';
    else if (char === '\\') out += '\\\\';
    else if (unit >= 0x20 && unit < 0x7f) out += char;
    else out += `\\x${unit.toString(16).padStart(4, '0')}`;
  }
  return `L"${out}"`;
}

/**
 * Resource script for a Windows executable or resource-only DLL: the version resource and icons.
 * Icon 1 is the app's, which Explorer shows; document and folder icons follow from 2, so a
 * registration can point at `file.dll,-2`. Paths are relative to the script.
 */
export function resourceScript(
  identity: AppIdentity,
  fileName: string,
  icons: readonly string[],
): string {
  const { parts } = windowsVersion(identity);
  const isDll = /\.dll$/i.test(fileName);
  return [
    ...icons.map((icon, i) => `${i + 1} ICON ${rcString(icon.replace(/\\/g, '/'))}`),
    '1 VERSIONINFO',
    `FILEVERSION ${parts.join(',')}`,
    `PRODUCTVERSION ${parts.join(',')}`,
    'FILEFLAGSMASK 0x3F',
    'FILEFLAGS 0x0',
    // VOS__WINDOWS32 runs on every 32-bit Windows, 95 included; VFT_APP or VFT_DLL.
    'FILEOS 0x4',
    `FILETYPE ${isDll ? '0x2' : '0x1'}`,
    'FILESUBTYPE 0x0',
    'BEGIN',
    '  BLOCK "StringFileInfo"',
    '  BEGIN',
    '    BLOCK "040904B0"',
    '    BEGIN',
    ...versionStrings(identity, fileName).map(
      ([key, value]) => `      VALUE ${rcString(key)}, ${rcWide(value)}`,
    ),
    '    END',
    '  END',
    '  BLOCK "VarFileInfo"',
    '  BEGIN',
    '    VALUE "Translation", 0x409, 1200',
    '  END',
    'END',
    '',
  ].join('\n');
}
