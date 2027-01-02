/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { isMessage, translate, type Message } from '../locale/messages.js';
import { isTccService, type TccService } from './types.js';

const SERVICE_NOUN: Readonly<Record<TccService, string>> = {
  camera: 'camera',
  microphone: 'microphoneNoun',
  'screen-recording': 'screen and system audio',
  'system-audio-only': 'system audio',
  location: 'current location',
  'speech-recognition': 'speech recognition',
  accessibility: 'accessibility features',
  'input-monitoring': 'keyboard and mouse input from any application',
  'full-disk-access': 'all files on this computer',
  'app-management': 'other applications in Applications',
  'files-and-folders': 'files and folders',
  'files:desktop': 'Desktop folder',
  'files:documents': 'Documents folder',
  'files:downloads': 'Downloads folder',
  'files:removable-volumes': 'files on a removable volume',
  'files:network-volumes': 'files on a network volume',
  bluetooth: 'Bluetooth',
  'local-network': 'devices on your local network',
  contacts: 'contacts',
  calendars: 'calendar',
  reminders: 'reminders',
  photos: 'photos',
  automation: 'other applications',
};

const DEFAULT_USAGE_BODY: Readonly<Record<TccService, string>> = {
  camera: 'This lets the app capture photos and video from your camera.',
  microphone: 'This lets the app record audio from your microphone.',
  'screen-recording':
    'Grant access to this application in Privacy & Security settings, located in System Settings.',
  'system-audio-only':
    'Grant access to this application in Privacy & Security settings to capture audio from other apps.',
  location: 'This allows the app to determine your approximate or precise geographic location.',
  'speech-recognition':
    'This allows the app to transcribe spoken audio using on-device or system speech recognition.',
  accessibility:
    'Grant access to this application in Privacy & Security settings, located in System Settings.',
  'input-monitoring':
    'Grant access to this application in Privacy & Security settings to monitor keystrokes while using other apps.',
  'full-disk-access':
    'This allows the app to read protected user files and system data across volumes.',
  'app-management':
    'This allows the app to install, update, modify, or delete other applications inside Applications.',
  'files-and-folders': 'This allows the app to read and modify files in your user folders.',
  'files:desktop': 'This allows the app to read and save files in your Desktop folder.',
  'files:documents': 'This allows the app to read and save files in your Documents folder.',
  'files:downloads': 'This allows the app to read and save files in your Downloads folder.',
  'files:removable-volumes': 'This allows the app to access files on connected external drives.',
  'files:network-volumes': 'This allows the app to access files on mounted network shares.',
  bluetooth: 'This lets the app discover and connect to nearby Bluetooth peripherals.',
  'local-network':
    'This lets the app discover and communicate with devices on the networks you use.',
  contacts: 'This allows the app to read and update people in your Contacts.',
  calendars: 'This allows the app to view and edit events in your Calendars.',
  reminders: 'This allows the app to view and create tasks in your Reminders.',
  photos: 'This allows the app to browse and import items from your Photos library.',
  automation: 'Allowing control will provide access to documents and data in the target app.',
};

type Translate = (key: Message, params?: Readonly<Record<string, string | number>>) => string;

const PROMPT_TITLES: Partial<Record<TccService, Message>> = {
  'screen-recording': '“{app}” would like to record this computer’s screen and audio.',
  'system-audio-only': '“{app}” would like to record this computer’s audio.',
  accessibility: '“{app}” would like to control this computer using accessibility features.',
  'input-monitoring': '“{app}” would like to receive keystrokes from any application.',
  'local-network': '“{app}” would like to find devices on local networks.',
  location: '“{app}” would like to use your current location.',
  bluetooth: '“{app}” would like to use Bluetooth.',
  'speech-recognition': '“{app}” would like to access Speech Recognition.',
  'app-management': '“{app}” would like to update or delete other applications.',
};

/** What a permission prompt says: who asks for what, and why. */
export function permissionPromptCopy(
  service: TccService,
  app: string,
  options: {
    readonly usageDescription?: string;
    readonly targetAppName?: string;
    readonly translate?: Translate;
  } = {},
): { readonly title: string; readonly body: string } {
  const t: Translate = options.translate ?? ((key, params) => translate('en-US', key, params));
  const localize = (text: string): string => (isMessage(text) ? t(text) : text);
  const known = PROMPT_TITLES[service];
  const target = options.targetAppName;
  const body = options.usageDescription?.trim() || localize(DEFAULT_USAGE_BODY[service]);
  if (known) return { title: t(known, { app }), body };
  if (service !== 'automation') {
    const noun = localize(SERVICE_NOUN[service]);
    return { title: t('“{app}” would like to access the {noun}.', { app, noun }), body };
  }
  return {
    title: target
      ? t('“{app}” wants access to control “{target}”.', { app, target })
      : t('“{app}” wants access to control another application.', { app }),
    body,
  };
}

/** Parses common macOS `tccutil` / CLI service aliases into a canonical `TccService`. */
const CLI_SERVICE_ALIASES: Readonly<Record<string, TccService>> = {
  camera: 'camera',
  microphone: 'microphone',
  mic: 'microphone',
  screen: 'screen-recording',
  screenrecording: 'screen-recording',
  screencapture: 'screen-recording',
  'screen-recording': 'screen-recording',
  systemaudio: 'system-audio-only',
  'system-audio-only': 'system-audio-only',
  location: 'location',
  speech: 'speech-recognition',
  speechrecognition: 'speech-recognition',
  'speech-recognition': 'speech-recognition',
  accessibility: 'accessibility',
  inputmonitoring: 'input-monitoring',
  listenEvent: 'input-monitoring',
  'input-monitoring': 'input-monitoring',
  fulldiskaccess: 'full-disk-access',
  systempolicyallfiles: 'full-disk-access',
  'full-disk-access': 'full-disk-access',
  appmanagement: 'app-management',
  systempolicyappbundles: 'app-management',
  'app-management': 'app-management',
  files: 'files-and-folders',
  'files-and-folders': 'files-and-folders',
  desktop: 'files:desktop',
  'files:desktop': 'files:desktop',
  documents: 'files:documents',
  'files:documents': 'files:documents',
  downloads: 'files:downloads',
  'files:downloads': 'files:downloads',
  removablevolumes: 'files:removable-volumes',
  'files:removable-volumes': 'files:removable-volumes',
  networkvolumes: 'files:network-volumes',
  'files:network-volumes': 'files:network-volumes',
  bluetooth: 'bluetooth',
  localnetwork: 'local-network',
  'local-network': 'local-network',
  contacts: 'contacts',
  addressbook: 'contacts',
  calendars: 'calendars',
  calendar: 'calendars',
  reminders: 'reminders',
  photos: 'photos',
  automation: 'automation',
  appleevents: 'automation',
};

export function resolveTccServiceAlias(raw: string): TccService | null {
  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-');
  if (isTccService(normalized)) return normalized;
  const compact = normalized.replace(/-/g, '');
  return CLI_SERVICE_ALIASES[normalized] ?? CLI_SERVICE_ALIASES[compact] ?? null;
}
