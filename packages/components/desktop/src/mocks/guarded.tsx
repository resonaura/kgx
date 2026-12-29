/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { guarded } from '../programs/broken.js';
import { PrintSheet } from '../programs/print/index.js';
import type { Guests } from './guests.js';
import { createPrograms } from './programs.js';
import type { MockSystem } from './system.js';

/** The programs of the desktop on a page, where they all draw in one tree: each has its guard. */
export const createGuardedPrograms = (
  guests: Guests,
  ...parts: Parameters<typeof createPrograms>
) => {
  const draw = createPrograms(...parts);
  return guarded((id, app: string, system: MockSystem) => {
    const guest = guests.of(app);
    return (
      <>
        {guest ? guest.draw({ id, system }) : draw(id, app, system)}
        <PrintSheet desk={guests.printing} window={id} />
      </>
    );
  });
};
