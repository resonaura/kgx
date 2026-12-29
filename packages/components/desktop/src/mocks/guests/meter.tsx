/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { ScreenPort } from '../../core/screen/port.js';
import { toHex } from '../../core/color/spaces.js';
import { MeterApp, meterMenus, MeterSession } from '../../programs/meter/index.js';
import type { Guest, GuestHome } from '../guests.js';
import { createPageHost } from '../page.js';
import type { MockSystem } from '../system.js';
import { useProgramWindow, type Props } from '../window.js';

const APP = 'meter';
/** The side of the picture of a colour. */
const SWATCH = 64;

const Meter = React.memo(function Meter({
  session,
  ...props
}: Props & { readonly session: MeterSession }) {
  return <MeterApp window={useProgramWindow(props)} session={session} />;
});

export function meterGuest({ keep }: GuestHome, screen: ScreenPort): Guest {
  let system: MockSystem | undefined;
  const session = new MeterSession(
    screen,
    {
      copy: createPageHost().copy,
      above: (above) => {
        for (const { id, appId } of system?.compositor.state().windows ?? [])
          if (appId === APP) system?.compositor.change(id, { above });
      },
      ...(typeof ClipboardItem === 'undefined'
        ? {}
        : {
            copyPicture: async (color) => {
              const canvas = document.createElement('canvas');
              canvas.width = SWATCH;
              canvas.height = SWATCH;
              const ctx = canvas.getContext('2d');
              if (!ctx) throw new Error('The picture cannot be made.');
              ctx.fillStyle = toHex(color);
              ctx.fillRect(0, 0, SWATCH, SWATCH);
              const blob = await new Promise<Blob>((resolve, reject) => {
                canvas.toBlob((made) =>
                  made ? resolve(made) : reject(new Error('The picture cannot be made.')),
                );
              });
              await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            },
          }),
    },
    keep(APP),
  );
  return {
    id: APP,
    draw: (props) => <Meter {...props} session={session} />,
    menus: () => meterMenus(session),
    start: (now) => {
      system = now;
      return () => screen.release();
    },
    end: () => undefined,
  };
}
