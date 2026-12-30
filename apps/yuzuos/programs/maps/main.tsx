/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname, join } from 'node:path';
import { MapsApp, mapsMenus, MapsSession } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { stateFile } from '../../src/apps/folders.js';
import { provideMaps } from '../../src/host/maps.js';
import { shareMenus } from '../../src/host/menus.js';
import { settingsFrom } from '../../src/host/settings.js';
import { nearStations, placeBy } from '../../src/services/locator/place.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`Maps: ${String(error)}`);

export default defineProgram({
  start: ({ desktop, files, host, resources }) => {
    provideMaps(resources);
    const settings = settingsFrom(desktop, report);
    const session = new MapsSession({
      storage: openStore(join(dirname(stateFile(process.env)), 'maps.json'), report),
      language: () => settings.state().wishes.timeLocale.preferredLanguages[0] ?? 'en',
      copy: (text) => void host.clipboard.writeText(text).catch(report),
      locate: async () => {
        const place = await placeBy(await nearStations());
        return place && { at: [place.lon, place.lat], accuracy: place.accuracyM ?? 1000 };
      },
    });
    const stop = shareMenus(
      host.applicationMenu,
      () => mapsMenus(session),
      [session.subscribe],
      report,
    );
    const go = (links: readonly string[]): void => void session.follow(links).catch(report);
    go(files);
    return {
      open: go,
      render: (window) => <MapsApp window={window} session={session} />,
      end: async () => {
        stop();
        session.dispose();
      },
    };
  },
});
