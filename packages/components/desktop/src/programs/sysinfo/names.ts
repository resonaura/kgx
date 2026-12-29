/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../locale/i18n.js';
import type { GroupId, SectionId } from './model.js';

export const GROUP_NAMES: Readonly<Record<GroupId, Message>> = {
  hardware: 'Hardware',
  network: 'Network',
  software: 'Software',
};

/** The overviews stand for the name of their group. */
export const SECTION_NAMES: Readonly<Record<SectionId, Message>> = {
  overview: 'Overview',
  audio: 'Audio',
  bluetooth: 'Bluetooth',
  camera: 'Camera',
  diagnostics: 'Diagnostics',
  graphics: 'Graphics/Displays',
  memory: 'Memory',
  storage: 'Storage',
  pci: 'PCI',
  power: 'Power',
  printers: 'Printers',
  thunderbolt: 'Thunderbolt/USB4',
  usb: 'USB',
  network: 'Interfaces',
  firewall: 'Firewall',
  locations: 'Locations',
  volumes: 'Volumes',
  wifi: 'Wi-Fi',
  software: 'System Software Overview',
  accessibility: 'Accessibility',
  applications: 'Applications',
  developer: 'Developer',
  extensions: 'Extensions',
  fonts: 'Fonts',
  frameworks: 'Frameworks',
  installations: 'Installations',
  logs: 'Logs',
  panes: 'Preference Panes',
  startup: 'Startup Items',
};

/** What a computer is called whose maker does not say it. */
export const MODEL_NAMES = {
  laptop: 'Yuzu Air',
  'all-in-one': 'Yuzu One',
  tower: 'Yuzu Tower',
  mini: 'Yuzu Mini',
} as const;
