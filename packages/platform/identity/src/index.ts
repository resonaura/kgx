/* SPDX-License-Identifier: Apache-2.0. */

export { decodePng, encodePng, isPng, type Rgba } from './image/png.js';
export { resize } from './image/resize.js';
export { VGA_PALETTE, medianCutPalette, type Rgb } from './image/quantize.js';
export { decodeIconBmp, encodeIconBmp, type BmpDepth } from './icon/bmp.js';
export { decodeIcoEntry, icoEntry, readIco, writeIco, type IcoEntry } from './icon/ico.js';
export { ICNS_SIZES, ICNS_TYPES, readIcnsTypes, writeIcns } from './icon/icns.js';
export {
  LEGACY_DEPTHS,
  LEGACY_SIZES,
  LINUX_SIZES,
  buildIcons,
  type IconSet,
  type IconSources,
} from './icon/build.js';

export { CATEGORIES, type AppCategory } from './config/category.js';
export {
  IdentityError,
  parseIdentity,
  slug,
  type AppIdentity,
  type DocumentType,
  type FolderIcon,
  type FontDisplay,
  type FontFaceSpec,
  type FontFormat,
  type FontStyle,
  type IconPaths,
  type PackageDefaults,
} from './config/identity.js';
export { IDENTITY_FILE, readIconSources, readIdentity } from './config/load.js';

export { infoPlist, type BundleFiles } from './platform/macos.js';
export { appStream, desktopEntry, mimeIconName, mimeInfo } from './platform/linux.js';
export { WEB_ICON_SIZES, webHead, webIconPath, webManifest } from './platform/web.js';
export { androidPackage, expoConfig, expoFontMap } from './platform/expo.js';
export {
  FONT_MIME_TYPES,
  inspectFontBytes,
  isNativeFontFormat,
  loadProjectFonts,
  readFontFile,
  registerWasmFonts,
  webFontAssetPath,
  webFontsCss,
  webFontsManifest,
  type LoadedFont,
  type ProjectFonts,
  type WasmFontRegistrar,
  type WebFontManifestEntry,
} from './platform/fonts.js';
export {
  bunWindowsOptions,
  resourceScript,
  versionStrings,
  windowsManifest,
  windowsVersion,
} from './platform/windows.js';
export {
  applyFolderIcon,
  encodeDesktopIni,
  linuxDirectoryEntry,
  windowsDesktopIni,
  type CommandRunner,
  type DesktopIniOptions,
  type FolderIconOptions,
  type FolderIconResult,
} from './platform/folder.js';
export {
  registerWindowsUser,
  unregisterWindowsUser,
  windowsProgId,
  windowsRegFile,
  windowsRegistration,
  windowsUnregFile,
  type RegistryEntry,
  type RegistryRemoval,
  type RegistryRoot,
  type RegistryValueType,
  type WindowsRegistrationOptions,
  type WindowsRegistrationPlan,
  type WindowsUserRegistrationOptions,
} from './platform/register.js';
export { plist, type PlistValue } from './platform/xml.js';

export {
  LANG_EN_US,
  RT,
  iconResources,
  versionResource,
  windowsResources,
  type Resource,
  type ResourceKey,
  type WindowsResourceOptions,
} from './resource/table.js';
export { readRes, writeRes } from './resource/res.js';
export { peChecksum, readPeResources, writeResourceDll, type DllOptions } from './resource/pe.js';

export {
  prepareDesktop,
  type DesktopBuild,
  type DesktopOptions,
  type DesktopPlatform,
  type IconLibrary,
} from './bundle/desktop.js';
export {
  prepareLegacyWindows,
  type LegacyWindowsBuild,
  type LegacyWindowsOptions,
} from './bundle/legacy.js';
