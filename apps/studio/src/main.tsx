/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Studio } from './studio.js';

const root = document.getElementById('root');
if (!root) throw new Error('Theme Studio root is missing.');
createRoot(root).render(
  <StrictMode>
    <Studio />
  </StrictMode>,
);
