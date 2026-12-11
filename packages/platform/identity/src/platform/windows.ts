/* SPDX-License-Identifier: Apache-2.0. */
import type { AppIdentity } from '../config/identity.js';
import { escapeXml } from './xml.js';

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

/**
 * Win32 application manifest (`RT_MANIFEST` 1): app identity, Common Controls 6 for XP+ theming,
 * `asInvoker` so UAC never prompts, Windows Vista through 11 compatibility and DPI awareness.
 */
export function windowsManifest(identity: AppIdentity): string {
  const { parts } = windowsVersion(identity);
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">',
    `  <assemblyIdentity version="${parts.join('.')}" processorArchitecture="*" name="${escapeXml(identity.id)}" type="win32" />`,
    `  <description>${escapeXml(identity.description || identity.name)}</description>`,
    '  <dependency>',
    '    <dependentAssembly>',
    '      <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*" />',
    '    </dependentAssembly>',
    '  </dependency>',
    '  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">',
    '    <security>',
    '      <requestedPrivileges>',
    '        <requestedExecutionLevel level="asInvoker" uiAccess="false" />',
    '      </requestedPrivileges>',
    '    </security>',
    '  </trustInfo>',
    '  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">',
    '    <application>',
    '      <supportedOS Id="{e2011457-1546-43c5-a5fe-008deee3d3f0}" />',
    '      <supportedOS Id="{35138b9a-5d96-4fbd-8e2d-a2440225f93a}" />',
    '      <supportedOS Id="{4a2f28e3-53b9-4441-ba9c-d69d4a4a6e38}" />',
    '      <supportedOS Id="{1f676c76-80e1-4239-95bb-83d0f6d0da78}" />',
    '      <supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}" />',
    '    </application>',
    '  </compatibility>',
    '  <application xmlns="urn:schemas-microsoft-com:asm.v3">',
    '    <windowsSettings>',
    '      <dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true</dpiAware>',
    '    </windowsSettings>',
    '  </application>',
    '</assembly>',
    '',
  ].join('\n');
}
