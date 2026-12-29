/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { EditorTab } from './session-types.js';
import type { Message } from '../../locale/i18n.js';

/** The name of a document. One that nobody has named yet is said in the language of the person. */
export const shownName = (
  { name, path }: Pick<EditorTab, 'name' | 'path'>,
  t: (key: Message) => string,
): string => (path ? name : name.replace(/^Untitled(?=( \d+)?\.\w+$)/, () => t('Untitled')));
