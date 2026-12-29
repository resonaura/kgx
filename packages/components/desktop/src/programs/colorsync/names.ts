/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ColorDeviceKind, ProfilePlace } from '../../core/icc/port.js';
import type { Intent } from '../../core/icc/transform.js';
import type { Message } from '../../locale/i18n.js';
import type { Model } from './model/convert.js';
import type { Tab } from './session.js';

export const TAB_NAMES: Readonly<Record<Tab, Message>> = {
  aid: 'Profile First Aid',
  profiles: 'Profiles',
  devices: 'Devices',
  filters: 'Filters',
  calculator: 'Calculator',
};
export const PLACE_NAMES: Readonly<Record<ProfilePlace, Message>> = {
  system: 'System',
  local: 'Computer',
  user: 'User',
  other: 'Other',
};
export const DEVICE_NAMES: Readonly<Record<ColorDeviceKind, Message>> = {
  display: 'Displays',
  printer: 'Printers',
  camera: 'Cameras',
  scanner: 'Scanners',
};
export const INTENT_NAMES: Readonly<Record<Intent, Message>> = {
  perceptual: 'Perceptual',
  relative: 'Relative Colorimetric',
  saturation: 'Saturation',
  absolute: 'Absolute Colorimetric',
};
/** The short names are the same in every language. */
export const MODEL_NAMES: Readonly<Record<Model, string>> = {
  rgb: 'RGB',
  cmyk: 'CMYK',
  lab: 'L*a*b*',
  xyz: 'XYZ',
  hsl: 'HSL',
  hex: 'Hex',
};
export const CLASS_NAMES: Readonly<Record<string, Message>> = {
  scnr: 'Input',
  mntr: 'Display',
  prtr: 'Output',
  link: 'Device-Link',
  spac: 'Colorspace',
  abst: 'Abstract',
  nmcl: 'Named Color',
};
export const TAG_NAMES: Readonly<Record<string, Message>> = {
  desc: 'Localized description strings',
  cprt: 'Copyright',
  wtpt: 'Media white-point tristimulus',
  bkpt: 'Media black-point tristimulus',
  rXYZ: 'Red colorant tristimulus',
  gXYZ: 'Green colorant tristimulus',
  bXYZ: 'Blue colorant tristimulus',
  rTRC: 'Red tone response curve',
  gTRC: 'Green tone response curve',
  bTRC: 'Blue tone response curve',
  kTRC: 'Tone response curve',
  chad: 'Chromatic adaptation matrix',
  dmnd: 'Localized device manufacturer description strings',
  dmdd: 'Localized device model description strings',
  vued: 'Localized viewing conditions description strings',
  A2B0: 'Intent-0, device to PCS conversion table',
  A2B1: 'Intent-1, device to PCS conversion table',
  A2B2: 'Intent-2, device to PCS conversion table',
  B2A0: 'Intent-0, PCS to device conversion table',
  B2A1: 'Intent-1, PCS to device conversion table',
  B2A2: 'Intent-2, PCS to device conversion table',
  gamt: 'PCS to gamut check table',
  calt: 'Calibration date and time',
  cicp: 'Coding-independent code points',
};
