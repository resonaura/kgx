/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { provideWebMaps } from '@kgx/maps/web';
import { MapsApp, mapsMenus, MapsSession, type Position } from '../../programs/maps/index.js';
import type { Guest, GuestHome } from '../guests.js';
import { createPageHost } from '../page.js';
import { useProgramWindow, type Props } from '../window.js';

const Maps = React.memo(function Maps({
  session,
  ...props
}: Props & { readonly session: MapsSession }) {
  return <MapsApp window={useProgramWindow(props)} session={session} />;
});

/** The browser asks the person itself, and only when the place is wanted. */
const locate = (): Promise<Position> =>
  new Promise((found, failed) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords: { longitude, latitude, accuracy } }) =>
        found({ at: [longitude, latitude], accuracy }),
      failed,
      { timeout: 15_000, enableHighAccuracy: true },
    );
  });

export function mapsGuest({ keep, locale }: GuestHome): Guest {
  provideWebMaps();
  const session = new MapsSession({
    storage: keep('maps'),
    language: () => locale().preferredLanguages[0] ?? 'en',
    copy: createPageHost().copy,
    ...(typeof navigator !== 'undefined' && 'geolocation' in navigator ? { locate } : {}),
  });
  return {
    id: 'maps',
    draw: (props) => <Maps {...props} session={session} />,
    menus: () => mapsMenus(session),
    open: (_links, given) => void session.follow(given),
    end: () => session.dispose(),
  };
}
