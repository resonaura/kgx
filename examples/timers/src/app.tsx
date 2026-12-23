/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useAdaptive } from '@kgx/ui';
import type { Timers } from './timers.js';
import { TouchTimers } from './touch.js';
import { TvTimers } from './tv.js';

/**
 * One app for a phone, a tablet, a desktop and a TV. How far away a person sits changes what a
 * screen is; how wide the window is only changes how it is laid out, and `TouchTimers` does that.
 */
export function TimersApp({ timers }: { readonly timers: Timers }) {
  const far = useAdaptive(({ device }) => device === 'tv');
  return far ? <TvTimers source={timers} /> : <TouchTimers source={timers} />;
}
