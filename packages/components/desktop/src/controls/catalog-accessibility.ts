/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ControlDefinition } from './types.js';

/** Full macOS Tahoe Accessibility Control Center catalog (General, Hearing, Motor, Vision). */
export const ACCESSIBILITY_CONTROLS: readonly ControlDefinition[] = [
  // General Accessibility
  {
    id: 'accessibility-shortcuts',
    category: 'accessibility',
    subcategory: 'Accessibility',
    label: 'Accessibility Shortcuts',
    icon: 'sliders',
    supportedSizes: ['1x1', '2x1'],
    defaultSize: '1x1',
    kind: 'action',
  },

  // Hearing Accessibility
  {
    id: 'background-sounds',
    category: 'accessibility',
    subcategory: 'Hearing Accessibility',
    label: 'Enable Background Sounds',
    shortLabel: 'Background Sounds',
    icon: 'music',
    supportedSizes: ['1x1', '2x1'],
    defaultSize: '1x1',
    kind: 'toggle',
  },

  // Motor Accessibility
  {
    id: 'accessibility-keyboard',
    category: 'accessibility',
    subcategory: 'Motor Accessibility',
    label: 'Accessibility Keyboard',
    icon: 'keyboard',
    supportedSizes: ['1x1', '2x1'],
    defaultSize: '1x1',
    kind: 'toggle',
  },

  // Vision Accessibility
  {
    id: 'dim-flashing-lights',
    category: 'accessibility',
    subcategory: 'Vision Accessibility',
    label: 'Dim Flashing Lights',
    icon: 'sun',
    supportedSizes: ['1x1', '2x1'],
    defaultSize: '1x1',
    kind: 'toggle',
  },
  {
    id: 'color-filters',
    category: 'accessibility',
    subcategory: 'Vision Accessibility',
    label: 'Enable Colour Filters',
    icon: 'palette',
    supportedSizes: ['1x1', '2x1'],
    defaultSize: '1x1',
    kind: 'toggle',
  },
  {
    id: 'increase-contrast',
    category: 'accessibility',
    subcategory: 'Vision Accessibility',
    label: 'Increase Contrast',
    icon: 'sun',
    supportedSizes: ['1x1', '2x1'],
    defaultSize: '1x1',
    kind: 'toggle',
  },
  {
    id: 'invert-colors',
    category: 'accessibility',
    subcategory: 'Vision Accessibility',
    label: 'Invert Colours',
    icon: 'palette',
    supportedSizes: ['1x1', '2x1'],
    defaultSize: '1x1',
    kind: 'toggle',
  },
  {
    id: 'reduce-motion',
    category: 'accessibility',
    subcategory: 'Vision Accessibility',
    label: 'Reduce Motion',
    icon: 'circle',
    supportedSizes: ['1x1', '2x1'],
    defaultSize: '1x1',
    kind: 'toggle',
  },
  {
    id: 'reduce-transparency',
    category: 'accessibility',
    subcategory: 'Vision Accessibility',
    label: 'Reduce Transparency',
    icon: 'layers',
    supportedSizes: ['1x1', '2x1'],
    defaultSize: '1x1',
    kind: 'toggle',
  },
  {
    id: 'smart-invert',
    category: 'accessibility',
    subcategory: 'Vision Accessibility',
    label: 'Smart Invert',
    icon: 'sparkles',
    supportedSizes: ['1x1', '2x1'],
    defaultSize: '1x1',
    kind: 'toggle',
  },
];
