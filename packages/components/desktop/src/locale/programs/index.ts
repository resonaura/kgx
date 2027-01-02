/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { desk } from './desk.js';
import { calculator } from './calculator.js';
import { calendar } from './calendar.js';
import { files } from './files.js';
import { editor } from './editor.js';
import { notes } from './notes.js';
import { pictures } from './pictures.js';
import { viewer } from './viewer.js';
import { explorer } from './explorer.js';
import { parts } from './parts.js';
import { camera } from './camera.js';
import { counts } from './counts.js';
import { details } from './details.js';
import { notices } from './notices.js';
import { reminders } from './apps/reminders.js';
import { mail } from './apps/mail.js';
import { voice } from './apps/voice.js';
import { actions } from './apps/actions.js';
import { shortcuts } from './apps/shortcuts.js';
import { stickies } from './apps/stickies.js';
import { disk } from './apps/disk.js';
import { consoles } from './apps/console.js';
import { print } from './apps/print.js';
import { sysinfo } from './apps/sysinfo.js';
import { NEARBY_WORDS } from './apps/nearby.js';
import { mapsWords } from './apps/maps.js';
import { accounts } from './apps/accounts.js';
import { panic } from './apps/panic.js';
import { launcherWords } from './apps/launcher.js';
import { voiceoverWords } from './apps/voiceover.js';
import { magnifier } from './apps/magnifier.js';
import { meter } from './apps/meter.js';
import { colorsync } from './apps/colorsync.js';
import { stocks } from './apps/stocks.js';
import { locatorWords } from './apps/locator.js';
import { messagesWords } from './apps/messages.js';
import { phoneMirrorWords } from './apps/phone-mirror.js';
import { appStoreWords } from './apps/app-store.js';
import { musicWords } from './apps/music.js';
import { cinemaWords } from '../../programs/movies/words.js';

const words = {
  ...desk,
  ...calculator,
  ...calendar,
  ...files,
  ...editor,
  ...notes,
  ...pictures,
  ...viewer,
  ...explorer,
  ...parts,
  ...camera,
  ...counts,
  ...details,
  ...notices,
  ...reminders,
  ...mail,
  ...voice,
  ...actions,
  ...shortcuts,
  ...stickies,
  ...disk,
  ...consoles,
  ...print,
  ...sysinfo,
  ...NEARBY_WORDS,
  ...mapsWords,
  ...accounts,
  ...panic,
  ...launcherWords,
  ...voiceoverWords,
  ...magnifier,
  ...meter,
  ...colorsync,
  ...stocks,
  ...locatorWords,
  ...messagesWords,
  ...phoneMirrorWords,
  ...appStoreWords,
  ...musicWords,
  ...cinemaWords,
};

/** What the programs themselves say. Of one type each, or the union of them all is too large. */
export const programWords: Readonly<Record<keyof typeof words, readonly [string, string]>> = words;
