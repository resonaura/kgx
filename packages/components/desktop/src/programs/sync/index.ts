/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export {
  SRP_G_2048,
  SRP_N_2048,
  SRP_N_BYTES,
  base64ToBytes,
  bigIntToBytes,
  bytesToBase64,
  bytesToBigInt,
  computeAppleSrpProofs,
  deriveAppleSrpPassword,
  generateSrpEphemeral,
  modPow,
  resolveAppleUrl,
  sha256,
  signInAppleICloud,
  verifyApple2FA,
} from './apple-srp.js';
export type {
  AppleAuthOptions,
  AppleICloudSession,
  ApplePending2FA,
  AppleSignInResult,
  AppleSrpProtocol,
} from './apple-srp.js';
export { appleRunsToMarkdown, decodeAppleNoteProtobuf, gunzipBytes } from './apple-notes-proto.js';
export type {
  AppleAttributeRun,
  AppleParagraphStyle,
  DecodedAppleNote,
} from './apple-notes-proto.js';
export { ICloudNotesClient } from './icloud-notes.js';
export type { ICloudNoteFolder, ICloudNoteRecord } from './icloud-notes.js';
export { ICloudPhotosClient, parseICloudPhotoRecords } from './icloud-photos.js';
export { ImmichClient } from './immich.js';
export type {
  ImmichAlbum,
  ImmichAsset,
  ImmichConfig,
  ImmichExifInfo,
  ImmichServerInfo,
} from './immich.js';
export { deduplicatePhotos, normalizeChecksum, normalizeFilenameStem } from './photo-dedup.js';
export type {
  DedupMatchReason,
  DeduplicationResult,
  DeduplicationStats,
  PhotoRecord,
  PhotoSourceKind,
  PhotoSourceRef,
  UnifiedPhoto,
} from './photo-dedup.js';
export { ObsidianVaultClient, parseObsidianNote } from './obsidian.js';
export type { ObsidianNote } from './obsidian.js';
export { ResoMdClient } from './resomd.js';
export type { ResoMdConfig, ResoMdDocument, ResoMdFlatDocument, ResoMdTreeNode } from './resomd.js';
export {
  PROXY_HEADER_COOKIE,
  PROXY_HEADER_ORIGIN,
  PROXY_HEADER_REFERER,
  PROXY_HEADER_RESPONSE_COOKIES,
  SYNC_PROXY_PATH,
  buildProxiedHeaders,
  effectiveSyncProxy,
  extractResponseCookies,
  getDefaultSyncProxy,
  mergeCookieHeaders,
  parseSetCookiePairs,
  resolveProxiedUrl,
  setDefaultSyncProxy,
} from './proxy.js';
