/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Specimen } from '../../../studio/src/gallery/types.js';
import { data } from './data.js';
import { display } from './display.js';
import { forms } from './forms.js';
import { materials } from './materials.js';
import { navigation } from './navigation.js';
import { overlays } from './overlays.js';
import { remote } from './remote.js';
import { system } from './system.js';

export const parts: readonly { readonly id: string; readonly specimens: readonly Specimen[] }[] = [
  { id: 'parts-forms', specimens: forms },
  { id: 'parts-overlays', specimens: overlays },
  { id: 'parts-navigation', specimens: navigation },
  { id: 'parts-display', specimens: display },
  { id: 'parts-data', specimens: data },
  { id: 'materials', specimens: materials },
  { id: 'remote', specimens: remote },
  { id: 'system', specimens: system },
];
