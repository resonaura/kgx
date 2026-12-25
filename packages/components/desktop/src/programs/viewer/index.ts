/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { ViewerApp } from './app.js';
export { viewerMenus } from './menus.js';
export { ViewerSession, type ViewerState } from './session.js';
export {
  DEFAULT_ADJUSTMENTS,
  DEFAULT_GRAIN,
  DEFAULT_PHOTO_EDIT,
  DEFAULT_TRANSFORM,
  FILTER_PRESETS,
  computeAutoEnhance,
  isPhotoEdited,
  presetById,
} from './presets.js';
export { bakeEditedPhotoPng, gradeImagePixels, type DecodedBitmap } from './image-ops.js';
export { hitTestMarkup, markupBoundsOf, moveMarkupItem, renderMarkupLayer } from './markup.js';
export { extractPdfPageText, renderPdfPageContent } from './pdf/content.js';
export { parsePdf } from './pdf/parser.js';
export { buildSamplePdf } from './pdf/samples.js';
export { createBlankPdfPage, writePdf } from './pdf/writer.js';
export type {
  ColorAdjustments,
  CropRect,
  FilterPresetId,
  GrainConfig,
  ImageTransform,
  InspectorTab,
  MarkupItem,
  MarkupPoint,
  MarkupStyle,
  MarkupTool,
  PageRotation,
  PdfDocumentModel,
  PdfPageModel,
  PdfTextSpan,
  PhotoEditState,
  RgbHistogram,
  SavedSignature,
} from './types.js';
