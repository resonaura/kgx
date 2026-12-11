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
  type IconPaths,
  type PackageDefaults,
} from './config/identity.js';
export { IDENTITY_FILE, readIconSources, readIdentity } from './config/load.js';

export { infoPlist, type BundleFiles } from './platform/macos.js';
export { appStream, desktopEntry, mimeIconName, mimeInfo } from './platform/linux.js';
export { WEB_ICON_SIZES, webHead, webIconPath, webManifest } from './platform/web.js';
export { androidPackage, expoConfig } from './platform/expo.js';
export {
  bunWindowsOptions,
  resourceScript,
  versionStrings,
  windowsVersion,
} from './platform/windows.js';
export { plist, type PlistValue } from './platform/xml.js';
