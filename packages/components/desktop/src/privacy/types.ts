/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SemanticColorToken } from '@kgx/ir';

export { permissionPromptCopy, resolveTccServiceAlias } from './copy.js';

/** Granular per-folder scopes under macOS "Files & Folders". */
export const FILES_FOLDER_SCOPES = [
  'desktop',
  'documents',
  'downloads',
  'removable-volumes',
  'network-volumes',
] as const;
export type FilesFolderScope = (typeof FILES_FOLDER_SCOPES)[number];

export const FILES_FOLDER_LABELS: Readonly<Record<FilesFolderScope, string>> = {
  desktop: 'Desktop Folder',
  documents: 'Documents Folder',
  downloads: 'Downloads Folder',
  'removable-volumes': 'Removable Volumes',
  'network-volumes': 'Network Volumes',
};

/**
 * All TCC permission services modeled after macOS Privacy & Security.
 * Includes `speech-recognition`, `app-management`, the separate `system-audio-only` sub-list
 * under Screen & System Audio Recording, and the 5 per-folder scopes under Files & Folders.
 */
export const TCC_SERVICES = [
  'camera',
  'microphone',
  'screen-recording',
  'system-audio-only',
  'location',
  'speech-recognition',
  'accessibility',
  'input-monitoring',
  'full-disk-access',
  'app-management',
  'files-and-folders',
  'files:desktop',
  'files:documents',
  'files:downloads',
  'files:removable-volumes',
  'files:network-volumes',
  'bluetooth',
  'local-network',
  'contacts',
  'calendars',
  'reminders',
  'photos',
  'automation',
] as const;
export type TccService = (typeof TCC_SERVICES)[number];

/** Top-level UI categories displayed in Settings -> Privacy & Security. */
export const PRIVACY_CATEGORY_IDS = [
  'location',
  'contacts',
  'calendars',
  'reminders',
  'photos',
  'speech-recognition',
  'bluetooth',
  'microphone',
  'camera',
  'local-network',
  'full-disk-access',
  'files-and-folders',
  'app-management',
  'screen-recording',
  'accessibility',
  'input-monitoring',
  'automation',
] as const;
export type PrivacyCategoryId = (typeof PRIVACY_CATEGORY_IDS)[number];

export const TCC_CLIENT_TYPES = [
  'bundle_id',
  'flatpak_id',
  'executable_path',
  'wine_prefix',
] as const;
export type TccClientType = (typeof TCC_CLIENT_TYPES)[number];

export const TCC_AUTH_VALUES = ['unknown', 'denied', 'allowed', 'limited'] as const;
export type TccAuthValue = (typeof TCC_AUTH_VALUES)[number];

export const TCC_AUTH_REASONS = ['user_consent', 'user_set', 'system_set'] as const;
export type TccAuthReason = (typeof TCC_AUTH_REASONS)[number];

/** One stored TCC permission decision matching `~/.local/share/yuzu-tccd/tcc.db`. */
export interface TccEntry {
  readonly service: TccService;
  readonly client: string;
  readonly clientType: TccClientType;
  readonly authValue: TccAuthValue;
  readonly authReason: TccAuthReason;
  /** Target application ID for Automation/IPC rules; empty string when unused. */
  readonly indirectObject: string;
  readonly lastModifiedAt: number;
  /** Optional epoch ms expiration (e.g., macOS Sequoia periodic Screen Recording re-confirm). */
  readonly expiresAt: number | null;
  /** Optional display metadata resolved from manifest/desktop entry. */
  readonly appName?: string;
}

export interface TccKey {
  readonly service: TccService;
  readonly client: string;
  readonly indirectObject?: string;
}

export interface PrivacyCategorySpec {
  readonly id: PrivacyCategoryId;
  readonly title: string;
  readonly description: string;
  readonly icon: string;
  readonly tint: SemanticColorToken;
  /** Group in macOS Sequoia Settings -> Privacy & Security list. */
  readonly group: 'personal' | 'hardware' | 'system';
  /** Elevated flow shows Deny / Open System Settings instead of direct Allow. */
  readonly elevated: boolean;
  /** Modifying toggles requires system password / biometric authentication. */
  readonly requiresAuth: boolean;
  /** Turning ON for a currently running app prompts "Quit & Reopen" / "Later". */
  readonly requiresRestart: boolean;
  /** Supports Privacy Indicators on External Displays setting. */
  readonly hasExternalIndicatorToggle?: boolean;
  /** Supports macOS Sequoia periodic re-confirmation expiry. */
  readonly supportsExpiry?: boolean;
}

export const PRIVACY_CATEGORIES: readonly PrivacyCategorySpec[] = [
  {
    id: 'location',
    title: 'Location Services',
    description:
      'Allow apps and system services to gather and use information based on your current location.',
    icon: 'map-pin',
    tint: 'hueBlue',
    group: 'personal',
    elevated: false,
    requiresAuth: false,
    requiresRestart: false,
  },
  {
    id: 'contacts',
    title: 'Contacts',
    description: 'Applications that have requested access to your contacts.',
    icon: 'users',
    tint: 'hueOrange',
    group: 'personal',
    elevated: false,
    requiresAuth: false,
    requiresRestart: false,
  },
  {
    id: 'calendars',
    title: 'Calendars',
    description: 'Applications that have requested access to your calendars and events.',
    icon: 'calendar',
    tint: 'hueRed',
    group: 'personal',
    elevated: false,
    requiresAuth: false,
    requiresRestart: false,
  },
  {
    id: 'reminders',
    title: 'Reminders',
    description: 'Applications that have requested access to your reminders.',
    icon: 'checklist',
    tint: 'hueAmber',
    group: 'personal',
    elevated: false,
    requiresAuth: false,
    requiresRestart: false,
  },
  {
    id: 'photos',
    title: 'Photos',
    description: 'Applications that have requested access to your photo library.',
    icon: 'image',
    tint: 'hueRose',
    group: 'personal',
    elevated: false,
    requiresAuth: false,
    requiresRestart: false,
  },
  {
    id: 'speech-recognition',
    title: 'Speech Recognition',
    description: 'Allow applications to transcribe speech using on-device or system recognition.',
    icon: 'mic',
    tint: 'hueViolet',
    group: 'personal',
    elevated: false,
    requiresAuth: false,
    requiresRestart: false,
  },
  {
    id: 'camera',
    title: 'Camera',
    description:
      'Allow the applications below to access your camera. Revoking access immediately stops active camera streams.',
    icon: 'video',
    tint: 'hueGreen',
    group: 'hardware',
    elevated: false,
    requiresAuth: false,
    requiresRestart: false,
    hasExternalIndicatorToggle: true,
  },
  {
    id: 'microphone',
    title: 'Microphone',
    description:
      'Allow the applications below to access your microphone. Revoking access immediately disconnects active audio inputs.',
    icon: 'mic',
    tint: 'hueOrange',
    group: 'hardware',
    elevated: false,
    requiresAuth: false,
    requiresRestart: false,
    hasExternalIndicatorToggle: true,
  },
  {
    id: 'screen-recording',
    title: 'Screen & System Audio Recording',
    description:
      'Allow the applications below to record the contents of your screen and audio, even while using other applications.',
    icon: 'screen-share',
    tint: 'hueViolet',
    group: 'hardware',
    elevated: true,
    requiresAuth: true,
    requiresRestart: true,
    supportsExpiry: true,
  },
  {
    id: 'bluetooth',
    title: 'Bluetooth',
    description: 'Allow the applications below to use Bluetooth devices.',
    icon: 'bluetooth',
    tint: 'hueBlue',
    group: 'hardware',
    elevated: false,
    requiresAuth: false,
    requiresRestart: false,
  },
  {
    id: 'local-network',
    title: 'Local Network',
    description:
      'Allow the applications below to find and communicate with devices on your local network.',
    icon: 'network',
    tint: 'hueTeal',
    group: 'hardware',
    elevated: false,
    requiresAuth: false,
    requiresRestart: false,
  },
  {
    id: 'full-disk-access',
    title: 'Full Disk Access',
    description:
      'Allow the applications below to access data like Mail, Messages, and protected user directories across all volumes.',
    icon: 'hard-drive',
    tint: 'textSecondary',
    group: 'system',
    elevated: false,
    requiresAuth: true,
    requiresRestart: true,
  },
  {
    id: 'files-and-folders',
    title: 'Files & Folders',
    description:
      'Allow applications to access files and folders in specific locations on your computer.',
    icon: 'folder',
    tint: 'hueCyan',
    group: 'system',
    elevated: false,
    requiresAuth: false,
    requiresRestart: false,
  },
  {
    id: 'app-management',
    title: 'App Management',
    description:
      'Allow the applications below to install, update, modify, or delete other applications inside Applications.',
    icon: 'package',
    tint: 'hueBlue',
    group: 'system',
    elevated: false,
    requiresAuth: true,
    requiresRestart: false,
  },
  {
    id: 'accessibility',
    title: 'Accessibility',
    description: 'Allow the applications below to control your computer and synthesize UI events.',
    icon: 'accessibility',
    tint: 'hueBlue',
    group: 'system',
    elevated: true,
    requiresAuth: true,
    requiresRestart: true,
  },
  {
    id: 'input-monitoring',
    title: 'Input Monitoring',
    description:
      'Allow the applications below to monitor input from your keyboard and pointer even while using other apps.',
    icon: 'keyboard',
    tint: 'hueViolet',
    group: 'system',
    elevated: true,
    requiresAuth: true,
    requiresRestart: true,
  },
  {
    id: 'automation',
    title: 'Automation',
    description:
      'Allow the applications below to control other applications through system IPC and scripting.',
    icon: 'sliders',
    tint: 'textSecondary',
    group: 'system',
    elevated: false,
    requiresAuth: false,
    requiresRestart: false,
  },
];

export const CATEGORY_BY_ID: Readonly<Record<PrivacyCategoryId, PrivacyCategorySpec>> =
  Object.fromEntries(PRIVACY_CATEGORIES.map((spec) => [spec.id, spec])) as Readonly<
    Record<PrivacyCategoryId, PrivacyCategorySpec>
  >;

export function isTccService(value: string): value is TccService {
  return (TCC_SERVICES as readonly string[]).includes(value);
}

export function isPrivacyCategoryId(value: string): value is PrivacyCategoryId {
  return (PRIVACY_CATEGORY_IDS as readonly string[]).includes(value);
}

export function categoryOfService(service: TccService): PrivacyCategorySpec {
  if (service === 'system-audio-only') return CATEGORY_BY_ID['screen-recording'];
  if (service.startsWith('files:')) return CATEGORY_BY_ID['files-and-folders'];
  return CATEGORY_BY_ID[service as PrivacyCategoryId];
}

export function folderServiceOf(scope: FilesFolderScope): TccService {
  return `files:${scope}`;
}

export function isElevatedService(service: TccService): boolean {
  return categoryOfService(service).elevated;
}

export function isSensitiveService(service: TccService): boolean {
  return categoryOfService(service).requiresAuth;
}

export function requiresRestartService(service: TccService): boolean {
  return categoryOfService(service).requiresRestart;
}

/** True when a TCC entry grants access and has not passed its optional expiration time. */
export function isEntryAllowed(entry: TccEntry | undefined, now = Date.now()): boolean {
  if (!entry) return false;
  if (entry.authValue !== 'allowed' && entry.authValue !== 'limited') return false;
  if (entry.expiresAt !== null && entry.expiresAt <= now) return false;
  return true;
}

export function effectiveAuthValue(entry: TccEntry | undefined, now = Date.now()): TccAuthValue {
  if (!entry) return 'unknown';
  if (entry.expiresAt !== null && entry.expiresAt <= now) return 'unknown';
  return entry.authValue;
}
