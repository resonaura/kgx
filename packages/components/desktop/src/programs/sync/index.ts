/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { AppleAccount, type AppleAccountState, type AppleKeep } from './apple/account.js';
export { AppleDevices, readAppleDevice } from './apple/find-my.js';
export { AppleError, AppleLine, type AppleProblem, type AppleWire } from './apple/line.js';
export { appleRunsToMarkdown, decodeAppleNoteProtobuf } from './apple/notes-proto.js';
export { appleNotes, type AppleNote } from './apple/notes.js';
export { applePhotos, parseICloudPhotoRecords } from './apple/photos.js';
export { readAppleSession, type AppleSession } from './apple/session.js';
export { AppleSignIn, type ApplePhone, type AppleStep } from './apple/sign-in.js';
export {
  SRP_G_2048,
  SRP_N_2048,
  SRP_N_BYTES,
  base64ToBytes,
  bigIntToBytes,
  bytesToBase64,
  bytesToBigInt,
  deriveAppleSrpPassword,
  modPow,
  sha256,
  type AppleSrpProtocol,
} from './apple/srp.js';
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
