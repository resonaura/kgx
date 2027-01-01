/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Program } from '../catalogue.js';

export const MESSAGES: Program = {
  id: 'messages',
  categories: ['Network', 'Office'],
  name: 'Messages',
  title: 'Messages',
  keywords: [
    'messages',
    'imessage',
    'sms',
    'mms',
    'chat',
    'matrix',
    'text',
    'сообщения',
    'чат',
    'смс',
    'переписка',
    'повідомлення',
  ],
  opens: ['x-scheme-handler/imessage', 'x-scheme-handler/sms'],
  width: 980,
  height: 660,
  ownTitle: 52,
  limits: { minWidth: 560, minHeight: 400 },
};
