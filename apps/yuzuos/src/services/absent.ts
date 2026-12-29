/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '@kgx/desktop';

/** In the place of a service that this computer does not have. The shell hides what is not there. */
export const absent = <State>(state: State) => {
  const { state: read, subscribe } = createValue(state);
  return { state: read, subscribe };
};
