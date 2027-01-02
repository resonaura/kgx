/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { STORE_APP_NAME } from '../../locale/programs/apps/app-store.js';
import type { Program } from '../catalogue.js';

export const APP_STORE: Program = {
  id: 'app-store',
  categories: ['System', 'Utility'],
  name: STORE_APP_NAME,
  title: STORE_APP_NAME,
  keywords: [
    'app store',
    'store',
    'apps',
    'install',
    'flatpak',
    'flathub',
    'wine',
    'proton',
    'exe',
    'msi',
    'updates',
    'магазин',
    'приложения',
    'установка',
    'обновления',
  ],
  opens: [
    'application/x-ms-dos-executable',
    'application/vnd.microsoft.portable-executable',
    'application/x-msi',
  ],
  width: 1080,
  height: 720,
  ownTitle: 52,
  limits: { minWidth: 720, minHeight: 480 },
};
