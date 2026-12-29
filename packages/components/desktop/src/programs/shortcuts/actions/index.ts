/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { APPS } from './apps.js';
import { SCRIPTING } from './scripting.js';
import { SYSTEM } from './system.js';
import { TEXT } from './text.js';
import type { Action, Param } from './types.js';
import { WEB } from './web.js';

export * from './types.js';
/** All that a shortcut can do. The names of the actions are kept in the shortcuts. */
export const ACTIONS: readonly Action[] = [...SCRIPTING, ...SYSTEM, ...APPS, ...WEB, ...TEXT];
const BY_ID = new Map(ACTIONS.map((one) => [one.id, one]));
export const actionOf = (id: string): Action | undefined => BY_ID.get(id);
export const paramOf = (action: string, id: string): Param | undefined =>
  actionOf(action)?.params.find((one) => one.id === id);
