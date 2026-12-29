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
import { desk } from './desk.js';
import { calculator } from './calculator.js';
import { calendar } from './calendar.js';
import { files } from './files.js';
import { editor } from './editor.js';
import { notes } from './notes.js';
import { pictures } from './pictures.js';
import { viewer } from './viewer.js';
import { notices } from './notices.js';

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
  ...desk,
  ...calculator,
  ...calendar,
  ...files,
  ...editor,
  ...notes,
  ...pictures,
  ...viewer,
  ...notices,
};
