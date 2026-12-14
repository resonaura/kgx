/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Contracts for the rest of the component kit. `decoration` always paints above content and never
 * receives input (rims, drag lenses).
 */

import { defineComponentContract } from './contract.js';

export const sliderContract = defineComponentContract({
  name: 'slider',
  slots: ['rail', 'fill', 'thumb', 'decoration'],
});

export const progressContract = defineComponentContract({
  name: 'progress',
  slots: ['track', 'fill'],
});

export const selectContract = defineComponentContract({
  name: 'select',
  slots: ['field', 'decoration'],
});

export const popoverContract = defineComponentContract({
  name: 'popover',
  slots: ['surface', 'option', 'decoration'],
  intents: { state: ['idle', 'active', 'selected'] },
  description: 'Floating option list shared by Select and Combobox.',
});

export const segmentedContract = defineComponentContract({
  name: 'segmented',
  slots: ['track', 'indicator', 'segment', 'decoration'],
});

export const tabsContract = defineComponentContract({
  name: 'tabs',
  slots: ['track', 'indicator', 'segment', 'decoration'],
});

export const menuContract = defineComponentContract({
  name: 'menu',
  slots: ['surface', 'item', 'separator', 'decoration'],
  intents: { tone: ['neutral', 'critical'], state: ['idle', 'active'] },
});

export const sheetContract = defineComponentContract({
  name: 'sheet',
  slots: ['backdrop', 'surface', 'handle', 'decoration'],
});

export const stepperContract = defineComponentContract({
  name: 'stepper',
  slots: ['field', 'button', 'separator', 'decoration'],
});

export const toolbarContract = defineComponentContract({
  name: 'toolbar',
  slots: ['group', 'decoration'],
});

export const sidebarContract = defineComponentContract({
  name: 'sidebar',
  slots: ['surface', 'item', 'separator', 'backdrop', 'decoration'],
  intents: { state: ['idle', 'active'] },
});

export const scrollbarContract = defineComponentContract({
  name: 'scrollbar',
  slots: ['track', 'thumb', 'decoration'],
  intents: { state: ['idle', 'hover', 'active'] },
});

export const KIT_CONTRACTS = [
  sliderContract,
  progressContract,
  selectContract,
  popoverContract,
  segmentedContract,
  tabsContract,
  menuContract,
  sheetContract,
  stepperContract,
  toolbarContract,
  sidebarContract,
  scrollbarContract,
] as const;
