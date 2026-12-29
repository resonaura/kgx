/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { common } from './common.js';
import { system } from './system.js';
import { shell } from './shell.js';
import { wireless } from './wireless.js';
import { privacy } from './privacy.js';
import { programs } from './programs.js';
import { monitor } from './monitor.js';
import { weather } from './weather.js';
import { time } from './time.js';
import { context } from './context.js';

export const words: Readonly<Record<string, string>> = {
  ...common,
  ...system,
  ...shell,
  ...wireless,
  ...privacy,
  ...programs,
  ...monitor,
  ...weather,
  ...time,
  ...context,
};
