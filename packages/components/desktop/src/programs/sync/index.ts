/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { AppleAccount, type AppleAccountState, type AppleKeep } from './apple/account.js';
export {
  ICLOUD_DRIVE_ROOT,
  createICloudDriveFolder,
  downloadICloudDriveFile,
  listICloudDriveFolder,
  renameICloudDriveItem,
  trashICloudDriveItem,
  uploadICloudDriveFile,
  type ICloudDriveItem,
} from './apple/drive.js';
export { AppleDevices, appleDeviceImageUrl, readAppleDevice } from './apple/find-my.js';
export { AppleError, AppleLine, type AppleProblem, type AppleWire } from './apple/line.js';
export {
  appleRunsToMarkdown,
  decodeAppleNoteProtobuf,
  encodeAppleNoteProtobuf,
} from './apple/notes-proto.js';
export {
  appleNotes,
  createAppleNote,
  defaultAppleNotesFolderId,
  deleteAppleNote,
  downloadAppleAttachments,
  mimeForUti,
  saveAppleNote,
  setAppleNotePinned,
  type AppleAttachmentMeta,
  type AppleNote,
  type AppleNotesResult,
  type DownloadedAppleAttachment,
} from './apple/notes.js';
export {
  applePhotos,
  parseICloudPhotoRecords,
  setApplePhotoDeleted,
  setApplePhotoFavorite,
  setApplePhotoHidden,
} from './apple/photos.js';
export {
  appleReminders,
  createAppleReminder,
  deleteAppleReminder,
  saveAppleReminder,
  type AppleReminder,
  type AppleReminderList,
  type AppleRemindersResult,
} from './apple/reminders.js';
export {
  deleteAppleVoiceMemo,
  downloadAppleVoiceMemo,
  ensureVoiceMemosDriveFolder,
  listAppleVoiceMemos,
  renameAppleVoiceMemo,
  uploadAppleVoiceMemo,
  type AppleVoiceMemoItem,
} from './apple/voice.js';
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
