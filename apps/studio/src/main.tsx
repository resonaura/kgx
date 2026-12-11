/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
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
