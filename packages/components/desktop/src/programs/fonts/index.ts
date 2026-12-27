/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { BUNDLED_FONT_FAMILIES, fontIdOf, GOOGLE_FONTS_CATALOG } from './catalog.js';
export { FontsApp } from './app.js';
export { fontsMenus } from './menus.js';
export {
  FontsSession,
  type FontsDetailTab,
  type FontsLayoutMode,
  type FontsSection,
} from './session.js';
export { parseFontMetadata, type ParsedFontMeta } from './sfnt.js';
export type {
  FontCategory,
  FontFaceInfo,
  FontFamilyRecord,
  FontsHost,
  FontSource,
  FontsState,
  GoogleFontCatalogItem,
  InstalledFontFile,
} from './types.js';
