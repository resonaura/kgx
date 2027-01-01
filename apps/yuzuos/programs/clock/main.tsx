/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isMessage, say } from '@kgx/desktop/data';
import { ClockApp, clockMenus, openClock } from '@kgx/desktop/programs';
import { defineProgram, type ShownWindow } from '@kgx/yuzu-host/program';
import { clockFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { settingsFrom } from '../../src/host/settings.js';
import { armed } from '../../src/services/kept/clock.js';
import { Teller } from '../../src/services/mail/here/tell.js';
import { openStore } from '../../src/services/store.js';

const SELF = { id: 'com.kazumigx.yuzuos.clock', name: 'Clock', icon: 'alarm-clock' };
const report = (error: unknown): void => console.error(`Clock: ${String(error)}`);

export default defineProgram({
  start: ({ host, windows, desktop, resources }) => {
    const settings = settingsFrom(desktop, report);
    const teller = new Teller(SELF);
    let told = 0;
    const soundsDir = join(resources, 'Sounds');
    const session = openClock(openStore(clockFile(process.env), report), {
      seedDefaults: false,
      soundBaseUrl: pathToFileURL(soundsDir).href,
      loadSoundAsset: async (asset) => {
        try {
          const bytes = await readFile(join(soundsDir, asset));
          return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        } catch {
          return null;
        }
      },
      notify: ({ title, body, actions }) => {
        const id = `clock-${(told += 1)}`;
        const words = (text: string): string =>
          isMessage(text) ? say(settings.state().wishes.timeLocale.preferredLanguages, text) : text;
        teller
          .tell({
            title,
            body,
            persistent: true,
            actions: actions.map((one) => ({ id: one.id, label: words(one.label) })),
            act: (action) => {
              if (action === 'default') show();
              else session.handleNotificationAction(id, action);
            },
          })
          .catch(report);
        return id;
      },
    });
    const follow = (): void => session.syncTimeLocale(settings.state().wishes.timeLocale);
    follow();
    const unfollow = settings.subscribe(follow);

    let main: ShownWindow | null = null;
    const show = (): void => {
      if (main) return main.focus();
      main = windows.open({ render: (space) => <ClockApp window={space} session={session} /> });
      main.onClose(() => {
        main = null;
        // Nobody hears what was only tried.
        if (session.state.state().ringing.length === 0) session.sounds.stop();
      });
    };
    session.start();
    const stopMenus = shareMenus(
      host.applicationMenu,
      () => clockMenus(session),
      [session.state.subscribe, session.view.subscribe],
      report,
    );
    return {
      open: show,
      // What is set goes on without a window.
      busy: {
        state: () => {
          const { alarms, timers, ringing } = session.state.state();
          return ringing.length > 0 || armed({ alarms, timers });
        },
        subscribe: session.state.subscribe,
      },
      end: async () => {
        stopMenus();
        unfollow();
        session.save();
        session.dispose();
        await teller.close();
      },
    };
  },
});
