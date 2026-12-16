/* SPDX-License-Identifier: Apache-2.0. */
import type { Category } from '../types.js';
import { aiCategory } from './ai.js';
import { spatialKitCategory } from './spatial-kit.js';
import { dataViewsCategory } from './data-views.js';
import { datesColorsCategory } from './dates-colors.js';
import { displayFeedbackCategory } from './display-feedback.js';
import { formsCategory } from './forms.js';
import { layoutCategory } from './layout.js';
import { navOverlaysCategory } from './nav-overlays.js';
import { chartsProCategory, voiceCategory } from './voice-charts.js';

export const catalogCategories: readonly Category[] = [
  layoutCategory,
  formsCategory,
  datesColorsCategory,
  displayFeedbackCategory,
  navOverlaysCategory,
  dataViewsCategory,
  spatialKitCategory,
  aiCategory,
  voiceCategory,
  chartsProCategory,
];
