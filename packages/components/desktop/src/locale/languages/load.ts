/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { subscribeWords, wordsVersion } from './words.js';

/** Changes when the words of a language come. */
export const useWords = (): number =>
  React.useSyncExternalStore(subscribeWords, wordsVersion, wordsVersion);
