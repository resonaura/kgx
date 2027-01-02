/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname, join } from 'node:path';
import { openWeather, WeatherApp, weatherMenus } from '@kgx/desktop/programs';
import { createAppWidgetBridge } from '@kgx/desktop/widgets';
import type { Plain } from '@kgx/yuzu-host';
import { defineProgram } from '@kgx/yuzu-host/program';
import { stateFile } from '../../src/apps/folders.js';
import { provideMaps } from '../../src/host/maps.js';
import { shareMenus } from '../../src/host/menus.js';
import { nearStations, placeBy } from '../../src/services/locator/place.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`Weather: ${String(error)}`);

export default defineProgram({
  start: ({ host, resources }) => {
    provideMaps(resources);
    const session = openWeather(
      openStore(join(dirname(stateFile(process.env)), 'weather.json'), report),
      undefined,
      { seedDemoLocations: false, locate: async () => placeBy(await nearStations()) },
    );
    const stop = shareMenus(
      host.applicationMenu,
      () => weatherMenus(session),
      [session.state.subscribe],
      report,
    );
    const widgets = createAppWidgetBridge({
      ipc: {
        send: (to, topic, data) => host.ipc.send(to, topic, data as Plain),
        on: (topic, listener) => host.ipc.on(topic, listener),
      },
      onQueryOptions: (_widgetId, queryKey) => {
        if (queryKey !== 'locations') return [];
        const locs = session.state.state().locations;
        return [
          { value: 'auto', label: 'Current Location' },
          ...locs
            .filter((loc) => loc.id !== 'current')
            .map((loc) => ({ value: loc.id, label: loc.name })),
        ];
      },
    });
    const stopWidgetPush = session.state.subscribe(() => {
      void widgets.reloadTimelines('com.kazumigx.yuzuos.weather.forecast').catch(() => undefined);
    });
    return {
      render: (window) => <WeatherApp window={window} session={session} />,
      end: async () => {
        stopWidgetPush();
        widgets.dispose();
        stop();
        session.dispose();
      },
    };
  },
});
